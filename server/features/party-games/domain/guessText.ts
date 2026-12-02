/** How a typed guess is compared with the secret word. Zero IO. */
import type { LocalizedTextMap } from "../../../../src/domain/types.js";

export interface GuessTarget {
  word: LocalizedTextMap;
  aliases?: string[] | undefined;
}

const ARTICLES = /^(?:the|a|an|der|die|das|ein|eine|einen)\s+/;
const HAN = /\p{Script=Han}/u;

export function normalizeGuessText(raw: string): string {
  const text = raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/ß/g, "ss")
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  // Chinese is written without spaces.
  return HAN.test(text) ? text.replace(/ /g, "") : text;
}

/** The spellings one text may stand for: with or without article, "ö" typed as "o" or "oe". */
function forms(raw: string): string[] {
  const lower = raw.toLowerCase().normalize("NFC");
  const spelledOut = lower.replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue");
  const result = new Set<string>();
  for (const variant of [lower, spelledOut]) {
    const text = normalizeGuessText(variant);
    if (!text) continue;
    result.add(text);
    result.add(text.replace(ARTICLES, ""));
  }
  return [...result];
}

function candidates(item: GuessTarget): string[] {
  const { word, aliases } = item;
  return [word.en, word["zh-CN"], word.de, word.id, ...(aliases ?? [])].flatMap(forms);
}

export function isCorrectGuess(guess: string, item: GuessTarget): boolean {
  const accepted = new Set(candidates(item));
  return forms(guess).some((form) => accepted.has(form));
}

/** Exactly one letter added, missing or wrong. */
function oneEditApart(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start += 1;
  let endA = a.length - 1;
  let endB = b.length - 1;
  while (endA >= start && endB >= start && a[endA] === b[endB]) {
    endA -= 1;
    endB -= 1;
  }
  return endA - start <= 0 && endB - start <= 0;
}

export function isCloseGuess(guess: string, item: GuessTarget): boolean {
  if (isCorrectGuess(guess, item)) return false;
  const typed = forms(guess);
  return candidates(item).some((word) => {
    // One letter off a very short word is a different word.
    if (word.length < (HAN.test(word) ? 3 : 4)) return false;
    return typed.some((form) => oneEditApart(form, word));
  });
}

/** The word with every letter blanked, so guessers know its length. */
export function maskWord(word: LocalizedTextMap): LocalizedTextMap {
  const mask = (text: string) => text.replace(/[\p{L}\p{N}]/gu, "_");
  return {
    en: mask(word.en),
    "zh-CN": mask(word["zh-CN"]),
    de: mask(word.de),
    id: mask(word.id),
  };
}
