/** Turns LRCLIB's text into lines the screen can follow. Pure. */
import type { LyricLine } from "../../../../src/domain/screen.js";

const STAMP = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const MAX_LINES = 400;
const MAX_LINE = 200;

/** LRC: one or more `[mm:ss.xx]` stamps in front of a line. Header tags have no stamp. */
export function parseSyncedLyrics(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(STAMP)];
    if (stamps.length === 0) continue;
    const text = raw.replace(STAMP, "").trim().slice(0, MAX_LINE);
    for (const [, minutes, seconds, fraction = ""] of stamps) {
      const atMs =
        Number(minutes) * 60_000 + Number(seconds) * 1000 + Number(fraction.padEnd(3, "0"));
      lines.push({ atMs, text });
    }
  }
  return lines.sort((a, b) => a.atMs! - b.atMs!).slice(0, MAX_LINES);
}

/** Lyrics without stamps: the lines only. */
export function parsePlainLyrics(text: string): LyricLine[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim().slice(0, MAX_LINE))
    .filter(Boolean)
    .slice(0, MAX_LINES)
    .map((line) => ({ atMs: null, text: line }));
}
