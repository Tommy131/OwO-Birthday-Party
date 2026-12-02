/** Pure deterministic state machine for Draw Chain (Gartic Phone style). Zero IO. */
import {
  applyCanvasOp,
  DRAWING_MAX_STROKES,
  sanitizeStroke,
  type CanvasOp,
  type DrawingStroke,
} from "../../../../src/domain/drawing.js";
import type {
  DrawChainBookView,
  DrawChainEntry,
  DrawChainPhase,
  GameAction,
  GameSeat,
} from "../../../../src/domain/gameViews.js";
import { accept, reject, shuffle, type EngineEnv, type EngineResult } from "./common.js";
import type { DrawGuessWordItem } from "./drawGuess.js";

const MAX_CHAIN_STEPS = 8;

export interface DrawChainState {
  kind: "draw_chain";
  step: number;
  phase: DrawChainPhase;
  stepNumber: number;
  totalSteps: number;
  players: GameSeat[];
  books: DrawChainBookView[];
  fallbackPrompts: string[];
  pendingTexts: Record<string, string>;
  pendingDrawings: Record<string, DrawingStroke[]>;
  draftDrawings: Record<string, DrawingStroke[]>;
  revealBookIndex: number;
  roundSeconds: number;
  autoAdvanceAt: number | null;
  timerEndsAt: number | null;
}

export function bookIndexForPlayer(
  playerCount: number,
  playerIndex: number,
  stepNumber: number
): number {
  return (playerIndex + (stepNumber - 1)) % Math.max(1, playerCount);
}

export function createDrawChain(
  seats: readonly GameSeat[],
  words: readonly DrawGuessWordItem[],
  env: EngineEnv,
  roundSeconds: number
): DrawChainState {
  const players = shuffle(seats, env.rng);
  const totalSteps = players.length === 2 ? 4 : Math.min(players.length, MAX_CHAIN_STEPS);
  const books: DrawChainBookView[] = players.map((seat, idx) => ({
    bookIndex: idx,
    ownerUserId: seat.userId,
    ownerName: seat.name,
    entries: [],
  }));
  const fallbackPrompts = shuffle(words, env.rng).map((w) => w.word.en);
  const safeSeconds = Math.max(15, roundSeconds);
  const durationMs = safeSeconds * 1000;

  return {
    kind: "draw_chain",
    step: 1,
    phase: "write_prompt",
    stepNumber: 1,
    totalSteps,
    players,
    books,
    fallbackPrompts,
    pendingTexts: {},
    pendingDrawings: {},
    draftDrawings: {},
    revealBookIndex: 0,
    roundSeconds: safeSeconds,
    autoAdvanceAt: env.now + durationMs,
    timerEndsAt: env.now + durationMs,
  };
}

export function applyDrawChainCanvasOp(
  state: DrawChainState,
  actorId: string,
  op: CanvasOp
): EngineResult<DrawChainState> {
  if (state.phase !== "draw_step") return reject("wrongPhase");
  if (!state.players.some((p) => p.userId === actorId)) return reject("notPlayer");
  if (actorId in state.pendingDrawings) return reject("alreadyDone");

  const current = state.draftDrawings[actorId] ?? [];
  const nextStrokes = applyCanvasOp(current, op);
  return accept({
    ...state,
    draftDrawings: {
      ...state.draftDrawings,
      [actorId]: nextStrokes,
    },
  });
}

function finalizeStep(state: DrawChainState, env: EngineEnv): DrawChainState {
  const playerCount = state.players.length;
  const books = state.books.map((book) => ({ ...book, entries: [...book.entries] }));

  for (let i = 0; i < playerCount; i += 1) {
    const player = state.players[i]!;
    const targetBookIdx = bookIndexForPlayer(playerCount, i, state.stepNumber);
    const book = books[targetBookIdx]!;
    let entry: DrawChainEntry;

    if (state.phase === "draw_step") {
      const strokes =
        state.pendingDrawings[player.userId] ?? state.draftDrawings[player.userId] ?? [];
      entry = {
        kind: "drawing",
        step: state.stepNumber,
        authorUserId: player.userId,
        authorName: player.name,
        strokes,
      };
    } else {
      const fallback =
        state.phase === "write_prompt"
          ? (state.fallbackPrompts[i % Math.max(1, state.fallbackPrompts.length)] ??
            "Birthday Party")
          : "...";
      entry = {
        kind: "text",
        step: state.stepNumber,
        authorUserId: player.userId,
        authorName: player.name,
        text: state.pendingTexts[player.userId] ?? fallback,
      };
    }
    book.entries.push(entry);
  }

  if (state.stepNumber >= state.totalSteps) {
    return {
      ...state,
      step: state.step + 1,
      phase: "reveal",
      books,
      pendingTexts: {},
      pendingDrawings: {},
      draftDrawings: {},
      revealBookIndex: 0,
      autoAdvanceAt: null,
      timerEndsAt: null,
    };
  }

  const nextStep = state.stepNumber + 1;
  const nextPhase: DrawChainPhase = nextStep % 2 === 0 ? "draw_step" : "guess_step";
  const durationMs = state.roundSeconds * 1000;
  return {
    ...state,
    step: state.step + 1,
    phase: nextPhase,
    stepNumber: nextStep,
    books,
    pendingTexts: {},
    pendingDrawings: {},
    draftDrawings: {},
    autoAdvanceAt: env.now + durationMs,
    timerEndsAt: env.now + durationMs,
  };
}

export function applyDrawChainAction(
  state: DrawChainState,
  actorId: string,
  action: GameAction,
  env: EngineEnv
): EngineResult<DrawChainState> {
  if (!state.players.some((p) => p.userId === actorId)) {
    return reject("notPlayer");
  }

  if (state.phase === "write_prompt" || state.phase === "guess_step") {
    if (action.type !== "draw_chain_submit_text") return reject("invalidAction");
    const text = action.text.trim();
    if (!text || text.length > 120) return reject("invalidText");
    const pendingTexts = { ...state.pendingTexts, [actorId]: text };
    const nextState: DrawChainState = { ...state, pendingTexts };
    if (state.players.every((p) => p.userId in pendingTexts)) {
      return accept(finalizeStep(nextState, env));
    }
    return accept(nextState);
  }

  if (state.phase === "draw_step") {
    if (action.type !== "draw_chain_submit_drawing") return reject("invalidAction");
    const cleanStrokes: DrawingStroke[] = [];
    for (const raw of action.strokes.slice(0, DRAWING_MAX_STROKES)) {
      const clean = sanitizeStroke(raw);
      if (clean) cleanStrokes.push(clean);
    }
    const pendingDrawings = { ...state.pendingDrawings, [actorId]: cleanStrokes };
    const draftDrawings = { ...state.draftDrawings, [actorId]: cleanStrokes };
    const nextState: DrawChainState = { ...state, pendingDrawings, draftDrawings };
    if (state.players.every((p) => p.userId in pendingDrawings)) {
      return accept(finalizeStep(nextState, env));
    }
    return accept(nextState);
  }

  return reject("wrongPhase");
}

export function advanceDrawChain(state: DrawChainState, env: EngineEnv): DrawChainState {
  if (
    state.phase === "write_prompt" ||
    state.phase === "draw_step" ||
    state.phase === "guess_step"
  ) {
    return finalizeStep(state, env);
  }
  if (state.phase === "reveal") {
    if (state.revealBookIndex + 1 < state.books.length) {
      return {
        ...state,
        step: state.step + 1,
        revealBookIndex: state.revealBookIndex + 1,
      };
    }
    return {
      ...state,
      step: state.step + 1,
      phase: "game_over",
    };
  }
  return state;
}
