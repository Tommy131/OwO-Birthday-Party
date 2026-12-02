import { useSyncExternalStore } from "react";

/** What the music player needs to drive the games page's own background music. */
export interface GameAudioControls {
  trackTitleKey: string;
  playing: boolean;
  muted: boolean;
  sfxEnabled: boolean;
  volume: number;
  togglePlaying(): void;
  toggleMuted(): void;
  toggleSfx(): void;
  setVolume(volume: number): void;
}

let current: GameAudioControls | null = null;
const listeners = new Set<() => void>();

/** The games page publishes its controls here while it is open, and clears them on leaving. */
export function publishGameAudio(next: GameAudioControls | null): void {
  current = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useGameAudioControls(): GameAudioControls | null {
  return useSyncExternalStore(subscribe, () => current);
}
