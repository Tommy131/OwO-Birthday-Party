/** The television in the living room: what the host can steer and what everyone may know. */
import type { SupportedLocale } from "./types.js";

export const SCREEN_MODES = ["auto", "game", "photos", "music"] as const;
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
  /** Language of the screen's texts and announcements. */
  locale: SupportedLocale;
}

export interface ScreenSnapshot {
  state: ScreenState;
  online: boolean;
  /** The screen is on and reading aloud, so phones keep quiet. */
  speaking: boolean;
}

export const DEFAULT_SCREEN_STATE: ScreenState = {
  mode: "auto",
  danmu: true,
  danmuSpeed: "normal",
  slideshow: true,
  slideSeq: 0,
  narration: true,
  locale: "en",
};
