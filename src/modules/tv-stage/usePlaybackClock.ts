/**
 * Where the song is right now. The server only says so every few seconds, so in between this
 * device counts on from the last answer, on its own clock.
 */
import { useCallback, useRef } from "react";
import type { NowPlaying } from "@domain/screen";

/** Answers this close to what was counted are network jitter, not a jump in the song. */
const JITTER_MS = 900;

interface Anchor {
  track: NowPlaying;
  progressMs: number;
  at: number;
}

const read = (anchor: Anchor, now: number): number =>
  Math.min(
    anchor.track.durationMs,
    anchor.progressMs + (anchor.track.playing ? now - anchor.at : 0)
  );

export function usePlaybackClock(track: NowPlaying): () => number {
  const anchor = useRef<Anchor | null>(null);
  const previous = anchor.current;
  if (!previous || previous.track !== track) {
    const now = Date.now();
    const steady =
      previous &&
      previous.track.trackId === track.trackId &&
      previous.track.playing === track.playing &&
      track.playing &&
      Math.abs(read(previous, now) - track.progressMs) < JITTER_MS;
    // A steady song keeps its count, so the words never twitch backwards.
    anchor.current = steady
      ? { ...previous, track }
      : { track, progressMs: track.progressMs, at: now };
  }
  return useCallback(() => read(anchor.current!, Date.now()), []);
}
