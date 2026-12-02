/** Loads and validates the declarative game data under `data/games/`. */
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { GameContent } from "../domain/session.js";

const localized = z.object({
  en: z.string().min(1),
  "zh-CN": z.string().min(1),
  de: z.string().min(1),
  id: z.string().min(1),
});

const options = z.array(z.string().min(1)).min(2).max(6);

const presetsFile = z.object({
  presets: z
    .array(
      z.object({
        id: z.string(),
        minPlayers: z.number().int().min(4),
        maxPlayers: z.number().int().max(30),
        roles: z.record(
          z.enum(["werewolf", "seer", "witch", "guard", "hunter", "villager"]),
          z.number().int().min(0)
        ),
        nightOrder: z.array(z.enum(["guard", "werewolf", "seer", "witch"])).min(1),
      })
    )
    .min(1),
});

const wordsFile = z.object({
  pairs: z
    .array(
      z.object({
        id: z.string(),
        category: z.string(),
        civilian: localized,
        undercover: localized,
        why: localized.optional(),
        origin: localized.optional(),
        sourceUrl: z.string().url().startsWith("https://").optional(),
      })
    )
    .min(1),
});

const missionsFile = z.object({
  missions: z
    .array(
      z.object({
        id: z.string(),
        kind: z.enum(["photo_cover", "photo_trio", "text_wish", "text_word", "ready_countdown"]),
        title: localized,
        detail: localized,
        points: z.number().int(),
      })
    )
    .min(1),
});

const triviaFile = z.object({
  questions: z
    .array(
      z.object({
        id: z.string(),
        question: localized,
        options: z.object({ en: options, "zh-CN": options, de: options, id: options }),
        correctIndex: z.number().int().min(0),
        funFact: localized,
      })
    )
    .min(1),
});

const drawGuessFile = z.object({
  words: z
    .array(
      z.object({
        id: z.string().min(1),
        category: localized,
        word: localized,
        aliases: z.array(z.string().min(1)).optional(),
      })
    )
    .min(1),
});

const coDrawFile = z.object({
  themes: z
    .array(
      z.object({
        id: z.string().min(1),
        title: localized,
        detail: localized,
      })
    )
    .min(1),
});

function readJson<T>(dir: string, file: string, schema: z.ZodType<T>): T {
  const raw = fs.readFileSync(path.join(dir, file), "utf8");
  return schema.parse(JSON.parse(raw));
}

/**
 * Missions and trivia are re-read on every call so the host can edit them without a restart.
 * A broken or missing file throws, which keeps a bad edit visible instead of silently swapping in
 * placeholder content.
 */
export function loadGameContent(dir = path.resolve(process.cwd(), "data/games")): GameContent {
  return {
    werewolfPresets: readJson(dir, "werewolf-presets.json", presetsFile).presets,
    wordPairs: readJson(dir, "undercover-words.json", wordsFile).pairs,
    missions: readJson(dir, "missions.json", missionsFile).missions,
    trivia: readJson(dir, "trivia.json", triviaFile).questions,
    drawGuessWords: readJson(dir, "draw-guess-words.json", drawGuessFile).words,
    coDrawThemes: readJson(dir, "co-draw-themes.json", coDrawFile).themes,
  };
}
