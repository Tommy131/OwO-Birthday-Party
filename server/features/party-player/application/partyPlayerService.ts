import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { AppConfig } from "../../../framework/config.js";
import { appError, err, ok, type Result } from "../../../framework/result.js";
import type { AuthUser } from "../../auth/domain/types.js";
import type { RealtimeHub } from "../../realtime/wsHub.js";
import { detectAudioMagic, normalizeJamUrl, normalizeTrackUrl } from "../domain/media.js";
import {
  BUILTIN_TRACKS,
  REBASE_BROADCAST_SEC,
  applyCommand,
  applyTrackEnded,
  expireSpeaker,
  positionAt,
  type PlayerCommand,
  type PlayerState,
  type PlayerTrack,
} from "../domain/playerState.js";
import type { SqlitePlayerStore, StoredTrack } from "../infrastructure/sqlitePlayerStore.js";

export const MAX_LIBRARY_TRACKS = 200;
const SAFE_AUDIO_FILENAME_RE = /^[a-f0-9-]{36}\.(mp3|wav|ogg|flac|m4a|aac)$/;

export interface PlayerSnapshot {
  state: PlayerState;
  tracks: PlayerTrack[];
  serverNowMs: number;
}

export interface SpeakerReport {
  deviceId: string;
  revision: number;
  positionSec: number | null;
  durationSec: number | null;
  endedTrackId?: string | undefined;
}

const controlForbidden = () =>
  appError("FORBIDDEN", "player.controlForbidden", "Only the host controls playback", 403);

/** Leaves storage details (file name, MIME type) on the server. */
function toPublicTrack(track: StoredTrack): PlayerTrack {
  return {
    id: track.id,
    source: track.source,
    title: track.title,
    artist: track.artist,
    url: track.url,
    addedByUserId: track.addedByUserId,
    addedByName: track.addedByName,
  };
}

export class PartyPlayerService {
  constructor(
    private readonly config: AppConfig,
    private readonly store: SqlitePlayerStore,
    private readonly realtimeHub: RealtimeHub,
    private readonly now: () => number = Date.now
  ) {}

  private audioDir(): string {
    return path.resolve(this.config.mediaUploadDir, "audio");
  }

  private tracks(): PlayerTrack[] {
    return [...BUILTIN_TRACKS, ...this.store.listTracks().map(toPublicTrack)];
  }

  private trackIds(): string[] {
    return this.tracks().map((track) => track.id);
  }

  /** Current state with a stale speaker removed (and everyone told about it). */
  private current(): PlayerState {
    const stored = this.store.loadState(this.now());
    const state = expireSpeaker(stored, this.now());
    if (state !== stored) {
      this.commit(state);
    }
    return state;
  }

  private commit(state: PlayerState): PlayerState {
    this.store.saveState(state);
    this.realtimeHub.broadcastPlayer({
      type: "player.state.updated",
      payload: { state, serverNowMs: this.now() },
    });
    return state;
  }

  private publishTracks(): PlayerTrack[] {
    const tracks = this.tracks();
    this.realtimeHub.broadcastPlayer({ type: "player.tracks.updated", payload: { tracks } });
    return tracks;
  }

  /** Called on a timer so listeners learn that the speaker went away. */
  sweep(): void {
    this.current();
  }

  snapshot(): PlayerSnapshot {
    const state = this.current();
    return { state, tracks: this.tracks(), serverNowMs: this.now() };
  }

  control(user: AuthUser, command: PlayerCommand): Result<PlayerSnapshot> {
    const state = this.current();
    if (user.role !== "host" && !state.guestControl) {
      return err(controlForbidden());
    }
    const trackIds = this.trackIds();
    if (command.action === "select" && !trackIds.includes(command.trackId)) {
      return err(appError("NOT_FOUND", "common.notFound", "Track not found", 404));
    }
    this.commit(applyCommand(state, command, trackIds, this.now(), Math.random()));
    return ok(this.snapshot());
  }

  setGuestControl(guestControl: boolean): PlayerSnapshot {
    const state = this.current();
    this.commit({ ...state, guestControl, revision: state.revision + 1, ...this.rebase(state) });
    return this.snapshot();
  }

  private rebase(state: PlayerState): Pick<PlayerState, "positionSec" | "anchorMs"> {
    return { positionSec: positionAt(state, this.now()), anchorMs: this.now() };
  }

  claimSpeaker(user: AuthUser, deviceId: string): PlayerSnapshot {
    const state = this.current();
    this.commit({
      ...state,
      ...this.rebase(state),
      revision: state.revision + 1,
      speaker: { deviceId, userId: user.id, name: user.displayName, lastSeenMs: this.now() },
    });
    return this.snapshot();
  }

  /** Without a speaker nothing is audible, so playback pauses. */
  releaseSpeaker(): PlayerSnapshot {
    const state = this.current();
    this.commit({
      ...state,
      ...this.rebase(state),
      revision: state.revision + 1,
      speaker: null,
      isPlaying: false,
    });
    return this.snapshot();
  }

  report(user: AuthUser, report: SpeakerReport): Result<{ revision: number }> {
    let state = this.current();
    const speaker = state.speaker;
    if (!speaker || speaker.deviceId !== report.deviceId || speaker.userId !== user.id) {
      return err(
        appError("CONFLICT", "player.notSpeaker", "This device is not the speaker", 409)
      );
    }
    state = { ...state, speaker: { ...speaker, lastSeenMs: this.now() } };
    if (report.revision !== state.revision) {
      this.store.saveState(state);
      return ok({ revision: state.revision });
    }

    let announce = false;
    if (report.durationSec !== null && report.durationSec !== state.durationSec) {
      state = { ...state, durationSec: report.durationSec };
      announce = true;
    }
    if (report.endedTrackId) {
      const next = applyTrackEnded(
        state,
        report.endedTrackId,
        this.trackIds(),
        this.now(),
        Math.random()
      );
      if (next !== state) {
        this.commit(next);
        return ok({ revision: next.revision });
      }
    } else if (report.positionSec !== null && state.isPlaying) {
      const drift = Math.abs(positionAt(state, this.now()) - report.positionSec);
      state = { ...state, positionSec: report.positionSec, anchorMs: this.now() };
      announce ||= drift > REBASE_BROADCAST_SEC;
    }

    if (announce) {
      this.commit(state);
    } else {
      this.store.saveState(state);
    }
    return ok({ revision: state.revision });
  }

  private ensureLibrarySpace() {
    return this.store.listTracks().length >= MAX_LIBRARY_TRACKS
      ? appError("CONFLICT", "player.libraryFull", "The party playlist is full", 409)
      : null;
  }

  addUpload(user: AuthUser, title: string, content: Buffer): Result<{ tracks: PlayerTrack[] }> {
    const full = this.ensureLibrarySpace();
    if (full) {
      return err(full);
    }
    const detected = detectAudioMagic(content);
    if (!detected) {
      return err(
        appError(
          "VALIDATION_ERROR",
          "player.unsupportedAudio",
          "Only MP3, WAV, OGG, FLAC, M4A or AAC audio is allowed",
          400
        )
      );
    }
    const id = randomUUID();
    const filename = `${id}.${detected.ext}`;
    fs.mkdirSync(this.audioDir(), { recursive: true });
    fs.writeFileSync(path.join(this.audioDir(), filename), content);
    this.store.addTrack(
      {
        id,
        source: "upload",
        title: title.trim().slice(0, 140) || "Party Track",
        artist: user.displayName,
        url: `/api/player/media/${filename}`,
        addedByUserId: user.id,
        addedByName: user.displayName,
        filename,
        mimeType: detected.mime,
      },
      content.length
    );
    return ok({ tracks: this.publishTracks() });
  }

  addUrl(user: AuthUser, rawUrl: string, title: string): Result<{ tracks: PlayerTrack[] }> {
    const full = this.ensureLibrarySpace();
    if (full) {
      return err(full);
    }
    const url = normalizeTrackUrl(rawUrl);
    if (!url) {
      return err(
        appError("VALIDATION_ERROR", "music.invalidUrl", "Use an https:// or /path audio URL", 400)
      );
    }
    const fallback = decodeURIComponentSafe(url.split("?")[0]!.split("/").pop() ?? "");
    this.store.addTrack(
      {
        id: randomUUID(),
        source: "url",
        title: (title.trim() || fallback || "Party Track").slice(0, 140),
        artist: user.displayName,
        url,
        addedByUserId: user.id,
        addedByName: user.displayName,
        filename: null,
        mimeType: null,
      },
      0
    );
    return ok({ tracks: this.publishTracks() });
  }

  removeTrack(user: AuthUser, id: string): Result<{ tracks: PlayerTrack[] }> {
    const track = this.store.listTracks().find((item) => item.id === id);
    if (!track) {
      return err(appError("NOT_FOUND", "common.notFound", "Track not found", 404));
    }
    if (user.role !== "host" && track.addedByUserId !== user.id) {
      return err(
        appError(
          "FORBIDDEN",
          "player.removeForbidden",
          "Only the host or the uploader can remove this track",
          403
        )
      );
    }
    const state = this.current();
    const before = this.trackIds();
    this.store.deleteTrack(id);
    if (track.filename) {
      fs.rmSync(path.join(this.audioDir(), track.filename), { force: true });
    }
    if (state.trackId === id) {
      const remaining = this.trackIds();
      const next = remaining[before.indexOf(id) % remaining.length]!;
      this.commit(
        applyCommand(state, { action: "select", trackId: next }, remaining, this.now(), 0)
      );
      if (!state.isPlaying) {
        this.commit(
          applyCommand(this.current(), { action: "pause" }, remaining, this.now(), 0)
        );
      }
    }
    return ok({ tracks: this.publishTracks() });
  }

  findMedia(filename: string): Result<{ filePath: string; mime: string; size: number }> {
    const track = SAFE_AUDIO_FILENAME_RE.test(filename)
      ? this.store.findByFilename(filename)
      : null;
    const filePath = path.join(this.audioDir(), filename);
    if (!track?.mimeType || !fs.existsSync(filePath)) {
      return err(appError("NOT_FOUND", "common.notFound", "Audio not found", 404));
    }
    return ok({ filePath, mime: track.mimeType, size: fs.statSync(filePath).size });
  }

  bindJam(user: AuthUser, rawUrl: string, label: string): Result<PlayerSnapshot> {
    const url = normalizeJamUrl(rawUrl);
    if (!url) {
      return err(
        appError(
          "VALIDATION_ERROR",
          "spotify.invalidSessionUrl",
          "Paste a Spotify Jam invite link",
          400
        )
      );
    }
    const state = this.current();
    this.commit({
      ...state,
      ...this.rebase(state),
      revision: state.revision + 1,
      jam: {
        url,
        label: label.trim().slice(0, 120),
        updatedByName: user.displayName,
        updatedAt: new Date(this.now()).toISOString(),
      },
    });
    return ok(this.snapshot());
  }

  clearJam(): PlayerSnapshot {
    const state = this.current();
    this.commit({ ...state, ...this.rebase(state), revision: state.revision + 1, jam: null });
    return this.snapshot();
  }
}

function decodeURIComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
