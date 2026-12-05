/**
 * The AI judge's mood and voiceprint, kept apart from drawing so they can be tested. The judge
 * only reads aloud: its mood follows the public phase of a match and decides nothing.
 */
import type { GameView } from "@domain/gameViews";

export type JudgeMood = "night" | "day" | "verdict" | "victory";

/** Frequency bands drawn around the judge and in its mouth. */
export const JUDGE_BANDS = 48;

/** The judge appears for the two games it hosts; `null` for anything else. */
export function judgeMood(game: GameView | null): JudgeMood | null {
  const play = game?.play;
  if (play?.kind === "werewolf") {
    if (play.phase === "game_over") return "victory";
    if (play.phase === "role_reveal" || play.phase.startsWith("night_")) return "night";
    if (play.phase === "hunter_shot" || play.phase === "day_vote") return "verdict";
    return "day";
  }
  if (play?.kind === "undercover") {
    if (play.phase === "game_over") return "victory";
    if (play.phase === "peek") return "night";
    if (play.phase === "vote") return "verdict";
    return "day";
  }
  return null;
}

/**
 * Folds an analyser's spectrum into `out.length` bands on a log scale over the range of a voice
 * (about 70 Hz to 4.2 kHz at 48 kHz and 2048 points), each 0 to 1, eased towards the new value.
 */
export function bandsFromSpectrum(
  spectrum: Uint8Array,
  out: Float32Array,
  binHz: number,
  ease = 0.5
): void {
  const low = Math.max(1, Math.round(70 / binHz));
  const high = Math.min(spectrum.length - 1, Math.max(low + out.length, Math.round(4200 / binHz)));
  for (let i = 0; i < out.length; i += 1) {
    const from = Math.floor(low * Math.pow(high / low, i / out.length));
    const to = Math.max(from + 1, Math.floor(low * Math.pow(high / low, (i + 1) / out.length)));
    let peak = 0;
    for (let k = from; k < to && k < spectrum.length; k += 1) peak = Math.max(peak, spectrum[k]!);
    out[i]! += (peak / 255 - out[i]!) * ease;
  }
}

/**
 * A voiceprint for speech the page cannot hear (the browser's own voice): `energy` is how loud
 * the current syllable is, shaped like a voice that is strongest in its low middle.
 */
export function bandsFromPulse(
  energy: number,
  out: Float32Array,
  random: () => number = Math.random,
  ease = 0.35
): void {
  for (let i = 0; i < out.length; i += 1) {
    const shape = Math.exp(-Math.pow(i / out.length - 0.22, 2) / 0.04) + 0.25;
    const target = Math.min(1, energy * shape * (0.55 + 0.45 * random()));
    out[i]! += (target - out[i]!) * ease;
  }
}

/** A quiet breathing line while nobody speaks. */
export function idleBands(out: Float32Array, seconds: number, ease = 0.2): void {
  for (let i = 0; i < out.length; i += 1) {
    const target = 0.03 + 0.02 * Math.sin(seconds * 1.5 + i * 0.4);
    out[i]! += (target - out[i]!) * ease;
  }
}

export function loudness(bands: Float32Array): number {
  let sum = 0;
  for (const value of bands) sum += value;
  return bands.length ? sum / bands.length : 0;
}

/** Heights of the bars in the judge's mouth, tallest in the middle, `min` to `max`. */
export function mouthHeights(bands: Float32Array, count: number, min: number, max: number): number[] {
  const middle = (count - 1) / 2;
  return Array.from({ length: count }, (_, i) => {
    const distance = Math.abs(i - middle);
    const band = bands[Math.min(bands.length - 1, Math.floor(distance * 3 + 2))] ?? 0;
    const reach = max * (1 - distance / (count + 2));
    return Math.max(min, Math.min(max, band * reach * 1.4));
  });
}
