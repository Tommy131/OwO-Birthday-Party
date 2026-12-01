/**
 * Client view of the instance-wide party player. The server owns the state; the
 * transitions here only drive the offline demo.
 */
import {
  BUILTIN_PARTY_TRACKS,
  getNextTrackIndex,
  getPrevTrackIndex,
  type MusicTrackSource,
  type PlayMode,
} from "./playlistLogic";

export interface SharedTrack {
  id: string;
  source: MusicTrackSource;
  title: string;
  artist: string;
  url: string;
  addedByUserId: string | null;
  addedByName: string | null;
}

export interface SpeakerDevice {
  deviceId: string;
  userId: string;
  name: string;
}

export interface JamBinding {
  url: string;
  label: string;
  updatedByName: string;
  updatedAt: string;
}

export interface SharedPlayerState {
  revision: number;
  trackId: string;
  isPlaying: boolean;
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

export const DEMO_TRACKS: SharedTrack[] = BUILTIN_PARTY_TRACKS.map((track) => ({
  id: track.id,
  source: track.source,
  title: track.title,
  artist: track.artist,
  url: track.url,
  addedByUserId: null,
  addedByName: null,
}));

export function initialDemoState(nowMs: number): SharedPlayerState {
  return {
    revision: 1,
    trackId: DEMO_TRACKS[0]!.id,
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

export function positionAt(state: SharedPlayerState, serverNowMs: number): number {
  const elapsed = state.isPlaying ? Math.max(0, serverNowMs - state.anchorMs) / 1000 : 0;
  const position = state.positionSec + elapsed;
  return state.durationSec === null ? position : Math.min(position, state.durationSec);
}

export function applyDemoCommand(
  state: SharedPlayerState,
  command: PlayerCommand,
  tracks: readonly SharedTrack[],
  nowMs: number
): SharedPlayerState {
  const base: SharedPlayerState = {
    ...state,
    positionSec: positionAt(state, nowMs),
    anchorMs: nowMs,
    revision: state.revision + 1,
  };
  const index = Math.max(
    0,
    tracks.findIndex((track) => track.id === state.trackId)
  );
  const start = (trackId: string): SharedPlayerState => ({
    ...base,
    trackId,
    isPlaying: true,
    positionSec: 0,
    durationSec: null,
  });

  switch (command.action) {
    case "play":
      return { ...base, isPlaying: true };
    case "pause":
      return { ...base, isPlaying: false };
    case "next": {
      const mode = state.playMode === "loop_one" ? "sequence" : state.playMode;
      return start(tracks[getNextTrackIndex(index, tracks.length, mode)]!.id);
    }
    case "prev":
      return start(tracks[getPrevTrackIndex(index, tracks.length)]!.id);
    case "select":
      return start(command.trackId);
    case "seek":
      return { ...base, positionSec: Math.max(0, command.positionSec) };
    case "mode":
      return { ...base, playMode: command.playMode };
    case "volume":
      return { ...base, volume: Math.min(1, Math.max(0, command.volume)) };
  }
}

/** Mirrors the server rule so the demo rejects the same links. */
export function isSpotifyJamUrl(raw: string): boolean {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:") {
      return false;
    }
    if (url.hostname === "spotify.link") {
      return /^\/[A-Za-z0-9_-]{4,64}\/?$/.test(url.pathname);
    }
    return (
      url.hostname === "open.spotify.com" &&
      /^\/(socialsession|jam)\/[A-Za-z0-9._-]{6,128}\/?$/.test(url.pathname)
    );
  } catch {
    return false;
  }
}
