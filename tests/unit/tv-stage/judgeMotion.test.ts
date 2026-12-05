import { describe, expect, it } from "vitest";
import type { GameView } from "../../../src/domain/gameViews.js";
import {
  bandsFromPulse,
  bandsFromSpectrum,
  idleBands,
  JUDGE_BANDS,
  judgeMood,
  loudness,
  mouthHeights,
} from "../../../src/modules/tv-stage/judgeMotion.js";

/** Only the fields the mood reads. */
const match = (kind: string, phase: string) => ({ play: { kind, phase } }) as unknown as GameView;

describe("The AI judge's mood", () => {
  it("follows the public phase of werewolf", () => {
    expect(judgeMood(match("werewolf", "role_reveal"))).toBe("night");
    expect(judgeMood(match("werewolf", "night_wolf"))).toBe("night");
    expect(judgeMood(match("werewolf", "night_witch"))).toBe("night");
    expect(judgeMood(match("werewolf", "day_discuss"))).toBe("day");
    expect(judgeMood(match("werewolf", "day_vote"))).toBe("verdict");
    expect(judgeMood(match("werewolf", "hunter_shot"))).toBe("verdict");
    expect(judgeMood(match("werewolf", "game_over"))).toBe("victory");
  });

  it("follows the public phase of undercover", () => {
    expect(judgeMood(match("undercover", "peek"))).toBe("night");
    expect(judgeMood(match("undercover", "clue"))).toBe("day");
    expect(judgeMood(match("undercover", "vote"))).toBe("verdict");
    expect(judgeMood(match("undercover", "game_over"))).toBe("victory");
  });

  it("stays away from the other games and from lobbies", () => {
    expect(judgeMood(null)).toBeNull();
    expect(judgeMood({ play: null } as unknown as GameView)).toBeNull();
    expect(judgeMood(match("trivia", "question"))).toBeNull();
    expect(judgeMood(match("draw_guess", "drawing"))).toBeNull();
  });
});

describe("The judge's voiceprint", () => {
  it("turns a loud voice spectrum into strong bands and silence into none", () => {
    const loud = new Uint8Array(1024).fill(230);
    const bands = new Float32Array(JUDGE_BANDS);
    for (let i = 0; i < 20; i += 1) bandsFromSpectrum(loud, bands, 48000 / 2048);
    expect(loudness(bands)).toBeGreaterThan(0.85);
    for (const value of bands) expect(value).toBeLessThanOrEqual(1);

    for (let i = 0; i < 40; i += 1) bandsFromSpectrum(new Uint8Array(1024), bands, 48000 / 2048);
    expect(loudness(bands)).toBeLessThan(0.01);
  });

  it("only listens to the range of a voice", () => {
    const hiss = new Uint8Array(1024);
    hiss.fill(255, 400); // above 9 kHz
    const bands = new Float32Array(JUDGE_BANDS);
    bandsFromSpectrum(hiss, bands, 48000 / 2048, 1);
    expect(loudness(bands)).toBe(0);
  });

  it("makes up a voice-shaped print for speech it cannot hear", () => {
    const bands = new Float32Array(JUDGE_BANDS);
    for (let i = 0; i < 20; i += 1) bandsFromPulse(1, bands, () => 1);
    const low = bands[Math.floor(JUDGE_BANDS * 0.22)]!;
    const high = bands[JUDGE_BANDS - 1]!;
    expect(low).toBeGreaterThan(high);
    expect(Math.max(...bands)).toBeLessThanOrEqual(1);
    for (let i = 0; i < 40; i += 1) bandsFromPulse(0, bands, () => 1);
    expect(loudness(bands)).toBeLessThan(0.01);
  });

  it("breathes quietly while nobody speaks", () => {
    const bands = new Float32Array(JUDGE_BANDS).fill(1);
    for (let i = 0; i < 60; i += 1) idleBands(bands, i / 40);
    expect(loudness(bands)).toBeLessThan(0.06);
    expect(Math.min(...bands)).toBeGreaterThan(0);
  });

  it("keeps the mouth bars inside the mouth, tallest in the middle", () => {
    const bands = new Float32Array(JUDGE_BANDS).fill(1);
    const heights = mouthHeights(bands, 11, 4, 30);
    expect(heights).toHaveLength(11);
    for (const h of heights) {
      expect(h).toBeGreaterThanOrEqual(4);
      expect(h).toBeLessThanOrEqual(30);
    }
    expect(heights[5]).toBeGreaterThan(heights[0]!);
    expect(heights[0]).toBe(heights[10]);
    expect(mouthHeights(new Float32Array(JUDGE_BANDS), 11, 4, 30).every((h) => h === 4)).toBe(true);
  });
});
