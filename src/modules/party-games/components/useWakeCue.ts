import { useCallback, useEffect, useRef, useState } from "react";

/** Short chime; iOS Safari has no vibration, so sound and a visual pulse always accompany it. */
function playChime(): void {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    return;
  }
  try {
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => void ctx.close();
    osc.start();
    osc.stop(ctx.currentTime + 0.46);
  } catch {
    // audio blocked until the first tap
  }
}

/** Vibrates, chimes and flashes when the server wakes this player (or on a manual test). */
export function useWakeCue(wakeSignal: number): { pulsing: boolean; cue: () => void } {
  const [pulsing, setPulsing] = useState(false);
  const timerRef = useRef<number | undefined>(undefined);
  const seenRef = useRef(wakeSignal);

  const cue = useCallback(() => {
    if (typeof navigator.vibrate === "function") {
      navigator.vibrate([120, 60, 120]);
    }
    playChime();
    setPulsing(true);
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setPulsing(false), 1600);
  }, []);

  useEffect(() => {
    if (wakeSignal > seenRef.current) {
      cue();
    }
    seenRef.current = wakeSignal;
  }, [wakeSignal, cue]);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  return { pulsing, cue };
}
