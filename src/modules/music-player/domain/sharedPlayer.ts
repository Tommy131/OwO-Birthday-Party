/** Client view of the instance-wide party player. The server owns the state. */
import type { MusicTrackSource, PlayMode } from "./playlistLogic";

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

export function positionAt(state: SharedPlayerState, serverNowMs: number): number {
  const elapsed = state.isPlaying ? Math.max(0, serverNowMs - state.anchorMs) / 1000 : 0;
  const position = state.positionSec + elapsed;
  return state.durationSec === null ? position : Math.min(position, state.durationSec);
}
