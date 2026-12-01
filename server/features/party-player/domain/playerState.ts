/**
 * Server-authoritative state of the single party player shared by the whole instance.
 * Pure transitions only: callers pass the clock and randomness in.
 */
export type PlayMode = "sequence" | "loop_one" | "shuffle";
export type TrackSource = "builtin" | "upload" | "url";

export interface PlayerTrack {
  id: string;
  source: TrackSource;
  title: string;
  artist: string;
  url: string;
  addedByUserId: string | null;
  addedByName: string | null;
}

/** The one device that produces sound. */
export interface SpeakerDevice {
  deviceId: string;
  userId: string;
  name: string;
  lastSeenMs: number;
}

export interface JamBinding {
  url: string;
  label: string;
  updatedByName: string;
  updatedAt: string;
}

export interface PlayerState {
  /** Bumped on every control change; speaker reports for older revisions are ignored. */
  revision: number;
  trackId: string;
  isPlaying: boolean;
  /** Playback position at `anchorMs` (server clock). */
  positionSec: number;
  anchorMs: number;
  durationSec: number | null;
  playMode: PlayMode;
  volume: number;
  guestControl: boolean;
  speaker: SpeakerDevice | null;
  jam: JamBinding | null;
}

export type PlayerCommand =
  | { action: "play" }
  | { action: "pause" }
  | { action: "next" }
  | { action: "prev" }
  | { action: "seek"; positionSec: number }
  | { action: "select"; trackId: string }
  | { action: "mode"; playMode: PlayMode }
  | { action: "volume"; volume: number };

export const SPEAKER_TTL_MS = 15_000;
/** Below this drift a speaker report moves the anchor without a broadcast. */
export const REBASE_BROADCAST_SEC = 1.5;

const BUILTIN: ReadonlyArray<[id: string, title: string, file: string]> = [
  ["builtin-lobby", "Lobby Lounge Mix", "bgm-lobby.mp3"],
  ["builtin-upbeat", "Celebration Groove", "bgm-party-upbeat.mp3"],
  ["builtin-undercover", "Speakeasy Noir", "bgm-undercover.mp3"],
  ["builtin-dawn", "Village Dawn", "bgm-werewolf-day.mp3"],
  ["builtin-night", "Midnight Howl", "bgm-werewolf-night.mp3"],
];

export const BUILTIN_TRACKS: ReadonlyArray<PlayerTrack> = BUILTIN.map(([id, title, file]) => ({
  id,
  source: "builtin",
  title,
  artist: "OwO Party OS",
  url: `/assets/games/audio/${file}`,
  addedByUserId: null,
  addedByName: null,
}));

export function initialPlayerState(nowMs: number): PlayerState {
  return {
    revision: 1,
    trackId: BUILTIN_TRACKS[0]!.id,
    isPlaying: false,
    positionSec: 0,
    anchorMs: nowMs,
    durationSec: null,
    playMode: "sequence",
    volume: 0.7,
    guestControl: false,
    speaker: null,
    jam: null,
  };
}

export function positionAt(state: PlayerState, nowMs: number): number {
  const elapsed = state.isPlaying ? Math.max(0, nowMs - state.anchorMs) / 1000 : 0;
  const position = state.positionSec + elapsed;
  return state.durationSec === null ? position : Math.min(position, state.durationSec);
}

function change(state: PlayerState, nowMs: number, patch: Partial<PlayerState>): PlayerState {
  return {
    ...state,
    positionSec: positionAt(state, nowMs),
    anchorMs: nowMs,
    ...patch,
    revision: state.revision + 1,
  };
}

function startTrack(
  state: PlayerState,
  trackId: string,
  isPlaying: boolean,
  nowMs: number
): PlayerState {
  return change(state, nowMs, { trackId, isPlaying, positionSec: 0, durationSec: null });
}

function neighbourTrack(
  state: PlayerState,
  trackIds: readonly string[],
  step: 1 | -1,
  rand: number
): string {
  const total = trackIds.length;
  const current = Math.max(0, trackIds.indexOf(state.trackId));
  if (step === 1 && state.playMode === "shuffle" && total > 1) {
    const offset = 1 + Math.floor(Math.min(0.999999, Math.max(0, rand)) * (total - 1));
    return trackIds[(current + offset) % total]!;
  }
  return trackIds[(current + step + total) % total]!;
}

export function applyCommand(
  state: PlayerState,
  command: PlayerCommand,
  trackIds: readonly string[],
  nowMs: number,
  rand: number
): PlayerState {
  switch (command.action) {
    case "play":
      return change(state, nowMs, { isPlaying: true });
    case "pause":
      return change(state, nowMs, { isPlaying: false });
    case "next":
      return startTrack(state, neighbourTrack(state, trackIds, 1, rand), true, nowMs);
    case "prev":
      return startTrack(state, neighbourTrack(state, trackIds, -1, rand), true, nowMs);
    case "select":
      return startTrack(state, command.trackId, true, nowMs);
    case "seek": {
      const limit = state.durationSec ?? Number.MAX_SAFE_INTEGER;
      return change(state, nowMs, {
        positionSec: Math.min(limit, Math.max(0, command.positionSec)),
      });
    }
    case "mode":
      return change(state, nowMs, { playMode: command.playMode });
    case "volume":
      return change(state, nowMs, { volume: Math.min(1, Math.max(0, command.volume)) });
  }
}

/** The speaker finished `endedTrackId`; late or duplicate reports change nothing. */
export function applyTrackEnded(
  state: PlayerState,
  endedTrackId: string,
  trackIds: readonly string[],
  nowMs: number,
  rand: number
): PlayerState {
  if (endedTrackId !== state.trackId || !state.isPlaying) {
    return state;
  }
  const next =
    state.playMode === "loop_one" ? state.trackId : neighbourTrack(state, trackIds, 1, rand);
  return startTrack(state, next, true, nowMs);
}

/** Forgets a silent speaker and pauses where it was last heard. */
export function expireSpeaker(state: PlayerState, nowMs: number): PlayerState {
  if (!state.speaker || nowMs - state.speaker.lastSeenMs <= SPEAKER_TTL_MS) {
    return state;
  }
  const stoppedAt = positionAt(state, state.speaker.lastSeenMs);
  return {
    ...state,
    speaker: null,
    isPlaying: false,
    positionSec: stoppedAt,
    anchorMs: nowMs,
    revision: state.revision + 1,
  };
}
