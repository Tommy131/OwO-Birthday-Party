/** The television in the living room: what the host can steer and what everyone may know. */
import type { SupportedLocale } from "./types.js";

export const SCREEN_MODES = ["auto", "game", "photos", "music", "karaoke"] as const;
export type ScreenMode = (typeof SCREEN_MODES)[number];

export const DANMU_SPEEDS = ["slow", "normal", "fast"] as const;
export type DanmuSpeed = (typeof DANMU_SPEEDS)[number];

export interface ScreenState {
  mode: ScreenMode;
  danmu: boolean;
  danmuSpeed: DanmuSpeed;
  slideshow: boolean;
  /** Counts the host's "next photo" presses. */
  slideSeq: number;
  narration: boolean;
  /** Show lyrics under the song. */
  lyrics: boolean;
  /** Guests may add songs to the host's Spotify queue. */
  requests: boolean;
  /** Language of the screen's texts and announcements. */
  locale: SupportedLocale;
}

/** The song on the connected Spotify account, playing or paused. */
export interface NowPlaying {
  /** Changes with the song. */
  trackId: string;
  title: string;
  artists: string;
  firstArtist: string;
  album: string;
  imageUrl: string | null;
  /** The track on Spotify, for attribution. */
  url: string | null;
  progressMs: number;
  durationMs: number;
  playing: boolean;
  fetchedAtMs: number;
  /** The guest who asked for this song. */
  requestedBy?: string | null;
}

export interface SpotifySearchResult {
  trackId: string;
  title: string;
  artists: string;
  imageUrl: string | null;
  durationMs: number;
}

export interface LyricWord {
  atMs: number;
  text: string;
}

export interface LyricLine {
  /** When the line is sung; `null` for lyrics without timing. */
  atMs: number | null;
  text: string;
  endMs?: number;
  /** Only some songs time every word. */
  words?: LyricWord[];
}

export interface TrackLyrics {
  trackId: string;
  synced: boolean;
  lines: LyricLine[];
}

export interface SpotifyAppSettings {
  clientId: string;
  /** Whether a client secret is in use; the secret itself is never sent to a browser. */
  secretSet: boolean;
  /** Where the values in use come from. */
  source: "settings" | "environment" | "none";
  /** To be entered at developer.spotify.com. */
  redirectUri: string;
}

export interface SpotifyStatus {
  /** Spotify app credentials are set, in the settings or the environment. */
  configured: boolean;
  connected: boolean;
  problem: "forbidden" | null;
  /** The connection allows adding songs to the queue; older ones have to connect again. */
  canQueue: boolean;
}

export interface ScreenSnapshot {
  state: ScreenState;
  nowPlaying: NowPlaying | null;
  online: boolean;
  /** The screen is on and reading aloud, so phones keep quiet. */
  speaking: boolean;
  /** Guests can add songs right now. */
  requestsOpen: boolean;
}

export const DEFAULT_SCREEN_STATE: ScreenState = {
  mode: "auto",
  danmu: true,
  danmuSpeed: "normal",
  slideshow: true,
  slideSeq: 0,
  narration: true,
  lyrics: true,
  requests: true,
  locale: "en",
};
