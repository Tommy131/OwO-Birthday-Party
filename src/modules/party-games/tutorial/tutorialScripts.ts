/**
 * Declarative "how to play" scripts. Every step is one animated scene plus a title and a body
 * from the locale files, so adding or reordering steps needs no new component code.
 */
import type { GameKind } from "@domain/gameViews";
import {
  GAME_BACKGROUNDS,
  GAME_CARD_BACK_URL,
  UNDERCOVER_CARD_BACK_URL,
  UNDERCOVER_ROLE_ASSETS,
  UNDERCOVER_WORD_CARD_URL,
  WEREWOLF_ROLE_ASSETS,
} from "@modules/party-games/domain/gameAssets";

/** How the actors of a scene move. */
export type SceneMotion =
  | "gather"
  | "deal"
  | "night"
  | "point"
  | "speak"
  | "vote"
  | "reveal"
  | "win";

export interface SceneActor {
  /** Portrait or card image; without one the actor is drawn as an emoji token. */
  imageUrl?: string;
  emoji?: string;
}

export interface TutorialStep {
  id: string;
  motion: SceneMotion;
  backdropUrl: string;
  actors: SceneActor[];
  titleKey: string;
  bodyKey: string;
}

const people = (...emoji: string[]): SceneActor[] => emoji.map((e) => ({ emoji: e }));
const cards = (count: number): SceneActor[] =>
  Array.from({ length: count }, () => ({ imageUrl: GAME_CARD_BACK_URL }));
const role = (name: keyof typeof WEREWOLF_ROLE_ASSETS): SceneActor => ({
  imageUrl: WEREWOLF_ROLE_ASSETS[name].imageUrl,
});

function steps(
  kind: GameKind,
  entries: Array<Omit<TutorialStep, "titleKey" | "bodyKey">>
): TutorialStep[] {
  return entries.map((entry) => ({
    ...entry,
    titleKey: `tutorial.${kind}.${entry.id}.title`,
    bodyKey: `tutorial.${kind}.${entry.id}.body`,
  }));
}

const night = GAME_BACKGROUNDS.werewolf_night;
const day = GAME_BACKGROUNDS.werewolf_day;
const lounge = GAME_BACKGROUNDS.undercover_lounge;
const loungeVote = GAME_BACKGROUNDS.undercover_vote;
const studio = GAME_BACKGROUNDS.draw_guess_studio;
const chainStudio = GAME_BACKGROUNDS.draw_chain_studio;
const coStudio = GAME_BACKGROUNDS.co_draw_studio;
const party = GAME_BACKGROUNDS.missions_party;
const stage = GAME_BACKGROUNDS.trivia_stage;

export const TUTORIALS: Record<GameKind, TutorialStep[]> = {
  werewolf: steps("werewolf", [
    { id: "goal", motion: "gather", backdropUrl: day, actors: [role("villager"), role("werewolf"), role("seer"), role("witch")] },
    { id: "join", motion: "gather", backdropUrl: day, actors: people("📱", "🙋", "🙋", "🙋", "🙋", "🙋") },
    { id: "card", motion: "deal", backdropUrl: day, actors: cards(4) },
    { id: "guard", motion: "night", backdropUrl: night, actors: [role("guard"), { emoji: "🛡️" }] },
    { id: "wolves", motion: "point", backdropUrl: night, actors: [role("werewolf"), role("werewolf"), { emoji: "🎯" }] },
    { id: "seer", motion: "reveal", backdropUrl: night, actors: [role("seer"), { emoji: "🔮" }] },
    { id: "witch", motion: "point", backdropUrl: night, actors: [role("witch"), { emoji: "💚" }, { emoji: "☠️" }] },
    { id: "hunter", motion: "point", backdropUrl: day, actors: [role("hunter"), { emoji: "🏹" }] },
    { id: "discuss", motion: "speak", backdropUrl: day, actors: people("🧑", "👩", "🧔", "👧") },
    { id: "vote", motion: "vote", backdropUrl: day, actors: people("🗳️", "🧑", "👩", "🧔") },
    { id: "win", motion: "win", backdropUrl: day, actors: [role("villager"), { emoji: "🏆" }, role("werewolf")] },
  ]),
  undercover: steps("undercover", [
    { id: "goal", motion: "gather", backdropUrl: lounge, actors: [{ imageUrl: UNDERCOVER_ROLE_ASSETS.civilian.imageUrl }, { imageUrl: UNDERCOVER_ROLE_ASSETS.undercover.imageUrl }] },
    { id: "join", motion: "gather", backdropUrl: lounge, actors: people("📱", "🙋", "🙋", "🙋") },
    { id: "card", motion: "deal", backdropUrl: lounge, actors: [{ imageUrl: UNDERCOVER_CARD_BACK_URL }, { imageUrl: UNDERCOVER_WORD_CARD_URL }, { imageUrl: UNDERCOVER_CARD_BACK_URL }] },
    { id: "clue", motion: "speak", backdropUrl: lounge, actors: [{ imageUrl: UNDERCOVER_WORD_CARD_URL }, ...people("🧑", "👩", "🧔")] },
    { id: "vote", motion: "vote", backdropUrl: loungeVote, actors: people("🗳️", "🧑", "👩", "🧔") },
    { id: "reveal", motion: "reveal", backdropUrl: loungeVote, actors: [{ imageUrl: UNDERCOVER_ROLE_ASSETS.undercover.imageUrl }, { emoji: "❗" }] },
    { id: "win", motion: "win", backdropUrl: loungeVote, actors: [{ imageUrl: UNDERCOVER_ROLE_ASSETS.civilian.imageUrl }, { emoji: "🏆" }, { imageUrl: UNDERCOVER_ROLE_ASSETS.undercover.imageUrl }] },
  ]),
  missions: steps("missions", [
    { id: "goal", motion: "gather", backdropUrl: party, actors: people("🤫", "🎯", "🎉") },
    { id: "join", motion: "gather", backdropUrl: party, actors: people("📱", "🙋", "🙋") },
    { id: "claim", motion: "point", backdropUrl: party, actors: people("📸", "✅") },
    { id: "win", motion: "win", backdropUrl: party, actors: people("🥈", "🏆", "🥉") },
  ]),
  draw_guess: steps("draw_guess", [
    { id: "goal", motion: "gather", backdropUrl: studio, actors: people("🎨", "🤝", "💡") },
    { id: "join", motion: "gather", backdropUrl: studio, actors: people("📱", "🙋", "🙋") },
    { id: "draw", motion: "point", backdropUrl: studio, actors: people("✏️", "🎂", "📺") },
    { id: "guess", motion: "speak", backdropUrl: studio, actors: people("💬", "🌍", "✅") },
    { id: "save", motion: "win", backdropUrl: studio, actors: people("🖼️", "⬇️", "🏆") },
  ]),
  draw_chain: steps("draw_chain", [
    { id: "goal", motion: "gather", backdropUrl: chainStudio, actors: people("📝", "🎨", "😂") },
    { id: "write", motion: "speak", backdropUrl: chainStudio, actors: people("📱", "✍️", "🤫") },
    { id: "pass", motion: "deal", backdropUrl: chainStudio, actors: people("🎨", "➡️", "💬") },
    { id: "reveal", motion: "reveal", backdropUrl: chainStudio, actors: people("📺", "📖", "🎉") },
    { id: "save", motion: "win", backdropUrl: chainStudio, actors: people("🖼️", "⬇️", "🏆") },
  ]),
  co_draw: steps("co_draw", [
    { id: "goal", motion: "gather", backdropUrl: coStudio, actors: people("🎂", "🎨", "🤝") },
    { id: "draw", motion: "point", backdropUrl: coStudio, actors: people("📱", "✏️", "📺") },
    { id: "safe", motion: "deal", backdropUrl: coStudio, actors: people("↩️", "🛡️", "✨") },
    { id: "save", motion: "win", backdropUrl: coStudio, actors: people("🖼️", "📸", "🎉") },
  ]),
  trivia: steps("trivia", [
    { id: "goal", motion: "gather", backdropUrl: stage, actors: people("🎂", "❓", "💡") },
    { id: "join", motion: "gather", backdropUrl: stage, actors: people("📱", "🙋", "🙋") },
    { id: "answer", motion: "vote", backdropUrl: stage, actors: people("🅰️", "🅱️", "🆎", "🅾️") },
    { id: "reveal", motion: "reveal", backdropUrl: stage, actors: people("✅", "📣") },
    { id: "win", motion: "win", backdropUrl: stage, actors: people("🥈", "🏆", "🥉") },
  ]),
};

/** Reading time for a step, so longer languages get longer on screen. */
export function stepDurationMs(text: string): number {
  // CJK text packs more reading into each character.
  const perCharacter = /[㐀-鿿]/.test(text) ? 180 : 65;
  return Math.max(5000, Math.min(14000, 2000 + text.length * perCharacter));
}

const seenKey = (userId: string, kind: GameKind) => `owo.tutorial.seen.${userId}.${kind}`;

export function hasSeenTutorial(userId: string, kind: GameKind): boolean {
  try {
    return window.localStorage.getItem(seenKey(userId, kind)) === "1";
  } catch {
    return false;
  }
}

export function markTutorialSeen(userId: string, kind: GameKind): void {
  try {
    window.localStorage.setItem(seenKey(userId, kind), "1");
  } catch {
    // Without storage the tutorial simply opens again next time.
  }
}
