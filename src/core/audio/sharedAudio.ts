/**
 * One Web Audio context for the whole app. iOS Safari only lets it sound after it was resumed
 * inside a user gesture, so the first tap or key press unlocks it for later cues.
 */
let context: AudioContext | null = null;

export function getSharedAudio(): AudioContext | null {
  if (context) return context;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    context = new Ctor();
  } catch {
    context = null;
  }
  return context;
}

export function unlockAudioOnGesture(): () => void {
  const unlock = () => {
    const audio = getSharedAudio();
    // "suspended" on every browser, "interrupted" on iOS after a call or a locked screen.
    if (audio && audio.state !== "running") void audio.resume().catch(() => {});
  };
  const events = ["pointerdown", "keydown"] as const;
  events.forEach((name) => window.addEventListener(name, unlock, { passive: true }));
  return () => events.forEach((name) => window.removeEventListener(name, unlock));
}

/** Short rising chime; silently does nothing while audio is still locked. */
export function playChime(): void {
  const ctx = getSharedAudio();
  if (!ctx) return;
  try {
    if (ctx.state !== "running") void ctx.resume().catch(() => {});
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.46);
  } catch {
    // The sound is only one of three cues; vibration and the screen flash remain.
  }
}
