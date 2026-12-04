/**
 * Which sentences can be prepared before they are needed. Pure: callers pass the dictionaries'
 * keys, the game content and the names. Anything private (cards, words, night results) never
 * appears here.
 */
import type { GameKind } from "../../../../src/domain/gameViews.js";
import type { SpokenPart, TextRef } from "../../../../src/domain/narration.js";
import type { LocalizedTextMap } from "../../../../src/domain/types.js";

export interface PlayerLimitsByKind {
  kind: GameKind;
  min: number;
  max: number;
}

/** A tutorial page is read as one clip: its title and its body. */
export interface TutorialPage {
  titleKey: string;
  bodyKey: string;
  params: { min: number; max: number };
}

export interface CatalogContent {
  triviaQuestions: LocalizedTextMap[];
  coDrawThemes: LocalizedTextMap[];
}

/** Rounds worth preparing; a longer match synthesizes the rest when it gets there. */
const ROUNDS = 8;

const FIXED_KEYS = [
  "games.narrate.lobby",
  "games.narrate.runoff",
  "games.narrate.gallery_vote",
  "games.narrate.werewolf.role_reveal",
  "games.narrate.werewolf.night_wolf",
  "games.narrate.werewolf.night_seer",
  "games.narrate.werewolf.night_witch",
  "games.narrate.werewolf.hunter_shot",
  "games.narrate.werewolf.day_vote",
  "games.narrate.werewolf.goodWins",
  "games.narrate.werewolf.werewolfWins",
  "games.narrate.undercover.peek",
  "games.narrate.undercover.vote",
  "games.narrate.undercover.civilianWins",
  "games.narrate.undercover.undercoverWins",
  "games.narrate.draw_guess.game_over",
  "games.narrate.draw_chain.game_over",
  "games.narrate.co_draw.creating",
  "games.narrate.co_draw.game_over",
  "games.narrate.trivia.game_over",
] as const;

const range = (from: number, to: number): number[] =>
  Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

export function tutorialPages(
  keys: readonly string[],
  limits: readonly PlayerLimitsByKind[]
): TutorialPage[] {
  return limits.flatMap(({ kind, min, max }) =>
    keys
      .filter((key) => key.startsWith(`tutorial.${kind}.`) && key.endsWith(".body"))
      .map((bodyKey) => ({
        titleKey: bodyKey.replace(/\.body$/, ".title"),
        bodyKey,
        params: { min, max },
      }))
  );
}

/** Sentences that need no player names: prepared once for every language. */
export function staticParts(content: CatalogContent): SpokenPart[] {
  const refs: TextRef[] = FIXED_KEYS.map((key) => ({ key }));
  for (const round of range(1, ROUNDS)) {
    refs.push(
      { key: "games.narrate.werewolf.night_guard", params: { round } },
      { key: "games.narrate.werewolf.day_discuss", params: { round } }
    );
  }
  for (const count of range(1, 14)) {
    refs.push({ key: "games.narrate.draw_guess.round_solved", params: { count } });
  }
  for (const number of range(1, content.triviaQuestions.length)) {
    refs.push(
      { key: "games.narrate.trivia.question", params: { number } },
      { key: "games.narrate.trivia.reveal", params: { number } }
    );
  }
  return [
    ...refs,
    ...content.triviaQuestions.map((text) => ({ text })),
    ...content.coDrawThemes.map((text) => ({ text })),
  ];
}

/** Sentences that name the players or depend on how many there are: prepared when a match starts. */
export function matchParts(
  kind: GameKind,
  names: readonly string[],
  drawRounds: number
): SpokenPart[] {
  const named = (key: string) => names.map((name) => ({ key, params: { name } }));
  if (kind === "werewolf") {
    return [
      ...named("games.narrate.werewolf.speaker"),
      ...named("games.narrate.werewolf.dawnPeacefulSpeaker"),
    ];
  }
  if (kind === "undercover") return named("games.narrate.undercover.clue");
  if (kind === "draw_guess") {
    return range(1, drawRounds).flatMap((round) =>
      names.flatMap((name) => [
        { key: "games.narrate.draw_guess.choosing", params: { round, name } },
        { key: "games.narrate.draw_guess.drawing", params: { round, name } },
      ])
    );
  }
  if (kind === "draw_chain") {
    const total = names.length;
    const steps = range(1, total).map((step) => ({
      key:
        step === 1
          ? "games.narrate.draw_chain.write_prompt"
          : step % 2 === 0
            ? "games.narrate.draw_chain.draw_step"
            : "games.narrate.draw_chain.guess_step",
      params: { step, total },
    }));
    const reveals = range(1, total).map((current) => ({
      key: "games.narrate.draw_chain.reveal",
      params: { current, total },
    }));
    return [...steps, ...reveals];
  }
  return [];
}
