import { describe, expect, it } from "vitest";
import { barLevel, waveSeed } from "../../../src/modules/tv-stage/Waveform.js";

describe("The wave of a song", () => {
  it("gives a song the same small number every time", () => {
    expect(waveSeed("track-a")).toBe(waveSeed("track-a"));
    expect(waveSeed("track-a")).not.toBe(waveSeed("track-b"));
    expect(waveSeed("")).toBeLessThan(1000);
    expect(waveSeed("track-a")).toBeGreaterThanOrEqual(0);
  });

  it("keeps every bar visible and inside its box", () => {
    const seed = waveSeed("track-a");
    for (let seconds = 0; seconds < 30; seconds += 0.37) {
      for (let at = 0; at <= 1; at += 0.1) {
        const level = barLevel(seed, at, seconds);
        expect(level).toBeGreaterThanOrEqual(0.04);
        expect(level).toBeLessThanOrEqual(1);
      }
    }
  });

  it("moves with the song's position and holds still when the position does", () => {
    const seed = waveSeed("track-a");
    expect(barLevel(seed, 0.5, 12)).toBe(barLevel(seed, 0.5, 12));
    expect(barLevel(seed, 0.5, 12)).not.toBe(barLevel(seed, 0.5, 12.2));
  });
});
