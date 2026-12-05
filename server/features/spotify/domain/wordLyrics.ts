/**
 * Reads the word timings of LRCLIB's "lyricsfile": a small, machine-written YAML document with
 * `lines[]` of `text`, `start_ms`, `end_ms` and `words[]` of `text`, `start_ms`. Only that shape
 * is understood; anything else yields nothing and the line-timed lyrics are used instead. Pure.
 */
import type { LyricLine, LyricWord } from "../../../../src/domain/screen.js";

const MAX_LINES = 400;
const MAX_WORDS = 80;
const MAX_TEXT = 200;
const FIELD = /^( *)(- )?([a-z_]+):(?: (.*))?$/;

/** A YAML scalar on one line: plain, 'single' or "double" quoted. `null` when it is anything else. */
function scalar(raw: string): string | null {
  if (raw.startsWith("'")) {
    return raw.length > 1 && raw.endsWith("'") ? raw.slice(1, -1).replaceAll("''", "'") : null;
  }
  if (raw.startsWith('"')) {
    try {
      const value: unknown = JSON.parse(raw);
      return typeof value === "string" ? value : null;
    } catch {
      return null;
    }
  }
  return /^[|>&*[{]/.test(raw) ? null : raw;
}

interface Draft {
  text: string;
  atMs: number | null;
  endMs: number | null;
  words: Array<{ text: string; atMs: number | null }>;
}

export function parseWordLyrics(document: string): LyricLine[] {
  const drafts: Draft[] = [];
  let inLines = false;
  let word: Draft["words"][number] | null = null;

  for (const row of document.split(/\r?\n/)) {
    if (!inLines) {
      inLines = row === "lines:";
      continue;
    }
    if (row.trim() === "") continue;
    const field = FIELD.exec(row);
    if (!field) return [];
    const [, indent = "", dash, key, raw = ""] = field;
    // The next top-level key ends the list.
    if (indent === "" && !dash) break;

    if (indent === "" && dash) {
      if (drafts.length >= MAX_LINES) break;
      drafts.push({ text: "", atMs: null, endMs: null, words: [] });
      word = null;
    }
    const line = drafts.at(-1);
    if (!line) return [];
    // A dash further in starts a word of the current line.
    if (indent !== "" && dash) {
      word = { text: "", atMs: null };
      if (line.words.length < MAX_WORDS) line.words.push(word);
    } else if (indent.length <= 2 && !dash) {
      word = null;
    }
    if (key === "words") continue;

    const value = scalar(raw.trim());
    if (value === null) return [];
    const target = word ?? line;
    if (key === "text") target.text = value.slice(0, MAX_TEXT);
    else if (key === "start_ms" && /^\d+$/.test(value)) target.atMs = Number(value);
    else if (key === "end_ms" && /^\d+$/.test(value) && !word) line.endMs = Number(value);
  }

  const lines = drafts.flatMap((draft): LyricLine[] => {
    if (draft.atMs === null) return [];
    const words = draft.words.filter((w): w is LyricWord => w.atMs !== null && w.text !== "");
    return [
      {
        atMs: draft.atMs,
        text: draft.text.trim(),
        ...(draft.endMs !== null ? { endMs: draft.endMs } : {}),
        ...(words.length > 0 ? { words } : {}),
      },
    ];
  });
  // Without a single timed word this document adds nothing.
  return lines.some((line) => line.words) ? lines.sort((a, b) => a.atMs! - b.atMs!) : [];
}
