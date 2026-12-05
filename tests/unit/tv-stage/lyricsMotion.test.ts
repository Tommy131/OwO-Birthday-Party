import { describe, expect, it } from "vitest";
import {
  currentLine,
  linePace,
  lineProgress,
} from "../../../src/modules/tv-stage/LyricsView.js";

const lines = [
  { atMs: 1000, text: "slow" },
  { atMs: 5000, text: "a very quick line with far too many words to sing slowly" },
  { atMs: 6000, text: "the one before a long solo" },
  { atMs: 60_000, text: "last" },
];

describe("Rolling lyrics", () => {
  it("fills a line as it is sung and not across a long break", () => {
    expect(lineProgress(lines, 0, 1000)).toBe(0);
    expect(lineProgress(lines, 0, 3000)).toBe(0.5);
    expect(lineProgress(lines, 0, 9000)).toBe(1);
    // 54 seconds until the next line, but it is not sung that slowly.
    expect(lineProgress(lines, 2, 13_000)).toBe(1);
    expect(lineProgress(lines, -1, 500)).toBe(0);
  });

  it("colours a line by how fast it is sung", () => {
    expect(linePace(lines, 0)).toBe("calm");
    expect(linePace(lines, 1)).toBe("quick");
  });

  it("finds the line being sung, and rolls along without timing", () => {
    const timed = { trackId: "t", synced: true, lines };
    expect(currentLine(timed, 500, 100_000)).toBe(-1);
    expect(currentLine(timed, 5500, 100_000)).toBe(1);
    const plain = { trackId: "t", synced: false, lines: lines.map((l) => ({ ...l, atMs: null })) };
    expect(currentLine(plain, 50_000, 100_000)).toBe(2);
  });
});
