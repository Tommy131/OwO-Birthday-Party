/** Pure deterministic state machine for collaborative Draw & Guess. Zero IO. */
import { applyCanvasOp, type CanvasOp, type DrawingStroke } from "../../../../src/domain/drawing.js";
import type {
  DrawGuessGuessEntry,
  DrawGuessPhase,
  DrawGuessRoundSummary,
  GameAction,
  GameSeat,
} from "../../../../src/domain/gameViews.js";
import type { LocalizedTextMap } from "../../../../src/domain/types.js";
import { accept, reject, shuffle, type EngineEnv, type EngineResult } from "./common.js";

export const DRAW_GUESS_REVEAL_MS = 8_000;
const MAX_GUESSES_LOG = 40;
/** One turn per seat, up to the most players the game takes. */
const MAX_ROUNDS = 15;

export interface DrawGuessWordItem {
  id: string;
  category: LocalizedTextMap;
  word: LocalizedTextMap;
  aliases?: string[] | undefined;
}

export interface DrawGuessState {
  kind: "draw_guess";
  step: number;
  phase: DrawGuessPhase;
  round: number;
  totalRounds: number;
  teamScore: number;
  drawerOrder: string[];
  players: GameSeat[];
  wordPool: DrawGuessWordItem[];
  currentWord: DrawGuessWordItem;
  strokes: DrawingStroke[];
  guesses: DrawGuessGuessEntry[];
  solvedBy: { userId: string; name: string; text: string } | null;
  history: DrawGuessRoundSummary[];
  roundSeconds: number;
  autoAdvanceAt: number | null;
  timerEndsAt: number | null;
}

export function currentDrawerId(state: DrawGuessState): string {
  const index = (state.round - 1) % Math.max(1, state.drawerOrder.length);
  return state.drawerOrder[index] ?? state.players[0]?.userId ?? "";
}

export function normalizeGuessText(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isCorrectGuess(guess: string, item: DrawGuessWordItem): boolean {
  const normalized = normalizeGuessText(guess);
  if (!normalized) return false;
  const candidates = [
    item.word.en,
    item.word["zh-CN"],
    item.word.de,
    item.word.id,
    ...(item.aliases ?? []),
  ];
  return candidates.some((candidate) => normalizeGuessText(candidate) === normalized);
}

export function createDrawGuess(
  seats: readonly GameSeat[],
  words: readonly DrawGuessWordItem[],
  env: EngineEnv,
  roundSeconds: number
): DrawGuessState {
  const shuffledSeats = shuffle(seats, env.rng);
  const ids = shuffledSeats.map((s) => s.userId);
  // Small groups draw twice, otherwise the match is over after a couple of turns.
  const drawerOrder = ids.length <= 3 ? [...ids, ...ids] : ids.slice(0, MAX_ROUNDS);
  const totalRounds = Math.max(1, drawerOrder.length);
  const wordPool = shuffle(words, env.rng);
  const currentWord = wordPool[0]!;
  const durationMs = Math.max(15, roundSeconds) * 1000;

  return {
    kind: "draw_guess",
    step: 1,
    phase: "drawing",
    round: 1,
    totalRounds,
    teamScore: 0,
    drawerOrder,
    players: [...seats],
    wordPool,
    currentWord,
    strokes: [],
    guesses: [],
    solvedBy: null,
    history: [],
    roundSeconds: Math.max(15, roundSeconds),
    autoAdvanceAt: env.now + durationMs,
    timerEndsAt: env.now + durationMs,
  };
}

function buildSummary(
  state: DrawGuessState,
  solvedBy: { userId: string; name: string } | null
): DrawGuessRoundSummary {
  const drawerId = currentDrawerId(state);
  const drawerName = state.players.find((p) => p.userId === drawerId)?.name ?? "";
  return {
    round: state.round,
    drawerUserId: drawerId,
    drawerName,
    word: state.currentWord.word,
    solved: solvedBy !== null,
    guessedByUserId: solvedBy?.userId ?? null,
    guessedByName: solvedBy?.name ?? null,
  };
}

export function applyDrawGuessAction(
  state: DrawGuessState,
  actorId: string,
  action: GameAction,
  env: EngineEnv
): EngineResult<DrawGuessState> {
  if (action.type !== "draw_guess_submit") return reject("invalidAction");
  if (state.phase !== "drawing") return reject("wrongPhase");

  const player = state.players.find((p) => p.userId === actorId);
  if (!player) return reject("notPlayer");
  if (actorId === currentDrawerId(state)) return reject("invalidAction");

  const text = action.text.trim();
  if (!text || text.length > 100) return reject("invalidText");

  const correct = isCorrectGuess(text, state.currentWord);
  const entry: DrawGuessGuessEntry = {
    id: `g-${state.guesses.length + 1}-${env.now}`,
    userId: actorId,
    name: player.name,
    text,
    correct,
    createdAt: new Date(env.now).toISOString(),
  };
  const guesses = [...state.guesses, entry].slice(-MAX_GUESSES_LOG);

  if (!correct) {
    return accept({ ...state, guesses });
  }

  const solvedBy = { userId: actorId, name: player.name, text };
  const revealUntil = env.now + DRAW_GUESS_REVEAL_MS;
  return accept({
    ...state,
    step: state.step + 1,
    phase: "round_reveal",
    teamScore: state.teamScore + 1,
    guesses,
    solvedBy,
    history: [...state.history, buildSummary(state, solvedBy)],
    autoAdvanceAt: revealUntil,
    timerEndsAt: revealUntil,
  });
}

export function applyDrawGuessCanvasOp(
  state: DrawGuessState,
  actorId: string,
  op: CanvasOp
): EngineResult<DrawGuessState> {
  if (state.phase !== "drawing") return reject("wrongPhase");
  if (actorId !== currentDrawerId(state)) return reject("notYourTurn");
  return accept({
    ...state,
    strokes: applyCanvasOp(state.strokes, op),
  });
}

export function advanceDrawGuess(state: DrawGuessState, env: EngineEnv): DrawGuessState {
  if (state.phase === "drawing") {
    const revealUntil = env.now + DRAW_GUESS_REVEAL_MS;
    return {
      ...state,
      step: state.step + 1,
      phase: "round_reveal",
      history: [...state.history, buildSummary(state, null)],
      autoAdvanceAt: revealUntil,
      timerEndsAt: revealUntil,
    };
  }
  if (state.phase === "round_reveal") {
    if (state.round >= state.totalRounds) {
      return {
        ...state,
        step: state.step + 1,
        phase: "game_over",
        autoAdvanceAt: null,
        timerEndsAt: null,
      };
    }
    const nextRound = state.round + 1;
    const nextWord = state.wordPool[(nextRound - 1) % state.wordPool.length]!;
    const durationMs = state.roundSeconds * 1000;
    return {
      ...state,
      step: state.step + 1,
      phase: "drawing",
      round: nextRound,
      currentWord: nextWord,
      strokes: [],
      guesses: [],
      solvedBy: null,
      autoAdvanceAt: env.now + durationMs,
      timerEndsAt: env.now + durationMs,
    };
  }
  return state;
}
