/** "It is your turn": vibration, chime and a full-screen flash, on whatever page is open. */
import { useCallback, useEffect, useRef, useState } from "react";
import { playChime, unlockAudioOnGesture } from "@core/audio/sharedAudio";
import type { RoomBus } from "@app/useLiveRoom";

const MUTE_KEY = "owo.wake.muted";
export const WAKE_FLASH_MS = 1600;

export interface WakeCue {
  flashing: boolean;
  /** Stays set until the player has looked, so the message outlives the flash. */
  pending: boolean;
  muted: boolean;
  toggleMuted(): void;
  /** Also used by the manual test button. */
  cue(): void;
  acknowledge(): void;
}

function readMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function useWakeCue(bus: RoomBus): WakeCue {
  const [flashing, setFlashing] = useState(false);
  const [pending, setPending] = useState(false);
  const [muted, setMuted] = useState(readMuted);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const timerRef = useRef<number | undefined>(undefined);

  const cue = useCallback(() => {
    if (typeof navigator.vibrate === "function") {
      navigator.vibrate([120, 60, 120]);
    }
    // iOS Safari cannot vibrate, so sound stays on unless the player turned it off.
    if (!mutedRef.current) playChime();
    setFlashing(true);
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setFlashing(false), WAKE_FLASH_MS);
  }, []);

  useEffect(() => unlockAudioOnGesture(), []);

  useEffect(
    () =>
      bus.subscribe((frame) => {
        if (frame.type === "game.private.wake" && frame.channel === "private") {
          setPending(true);
          cue();
        }
      }),
    [bus, cue]
  );

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  return {
    flashing,
    pending,
    muted,
    toggleMuted() {
      setMuted((current) => {
        try {
          window.localStorage.setItem(MUTE_KEY, current ? "0" : "1");
        } catch {
          // Private mode: the choice lasts for this page.
        }
        return !current;
      });
    },
    cue,
    acknowledge: useCallback(() => setPending(false), []),
  };
}
