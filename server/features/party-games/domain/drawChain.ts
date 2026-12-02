/** Pure deterministic state machine for Draw Chain (Gartic Phone style). Zero IO. */
import {
  applyCanvasOp,
  DRAWING_MAX_STROKES,
  ERASER_COLOR,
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
import type { LocalizedTextMap } from "../../../../src/domain/types.js";
import { accept, reject, shuffle, type EngineEnv, type EngineResult } from "./common.js";
import type { DrawGuessWordItem } from "./drawGuess.js";
import {
  castGalleryVote,
  everyoneVoted,
  GALLERY_VOTE_MS,
  type GalleryEntry,
  type GalleryVotes,
} from "./gallery.js";

const MAX_CHAIN_STEPS = 8;

export interface DrawChainState {
  kind: "draw_chain";
  step: number;
  phase: DrawChainPhase;
  stepNumber: number;
  totalSteps: number;
  players: GameSeat[];
  books: DrawChainBookView[];
  fallbackPrompts: LocalizedTextMap[];
  pendingTexts: Record<string, string>;
  pendingDrawings: Record<string, DrawingStroke[]>;
  draftDrawings: Record<string, DrawingStroke[]>;
  revealBookIndex: number;
  /** The reveal turns one page at a time. */
  revealEntryIndex: number;
  /** `bookIndex:step` → did this guess get it right? Decided during the reveal. */
  verdicts: Record<string, boolean>;
  gallery: GalleryEntry[];
  votes: GalleryVotes;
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
  const totalSteps = Math.min(players.length, MAX_CHAIN_STEPS);
  const books: DrawChainBookView[] = players.map((seat, idx) => ({
    bookIndex: idx,
    ownerUserId: seat.userId,
    ownerName: seat.name,
    entries: [],
  }));
  const fallbackPrompts = shuffle(words, env.rng).map((w) => w.word);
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
    revealEntryIndex: 0,
    verdicts: {},
    gallery: [],
    votes: {},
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
      const typed = state.pendingTexts[player.userId];
      // Somebody who wrote nothing gets a stand-in every reader sees in their own language.
      const standIn =
        state.phase === "write_prompt"
          ? state.fallbackPrompts[i % Math.max(1, state.fallbackPrompts.length)]
          : undefined;
      entry = {
        kind: "text",
        step: state.stepNumber,
        authorUserId: player.userId,
        authorName: player.name,
        text: typed ?? standIn?.en ?? "...",
        ...(typed === undefined && standIn ? { localized: standIn } : {}),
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
      revealEntryIndex: 0,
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

/** The guess shown last in the reveal, if that page is a guess somebody can judge. */
export function pageToJudge(state: DrawChainState): { key: string; bookOwnerId: string } | null {
  if (state.phase !== "reveal") return null;
  const book = state.books[state.revealBookIndex];
  const entry = book?.entries[state.revealEntryIndex];
  if (!book || !entry || entry.kind !== "text" || entry.step === 1) return null;
  return { key: `${book.bookIndex}:${entry.step}`, bookOwnerId: book.ownerUserId };
}

export function applyDrawChainAction(
  state: DrawChainState,
  actorId: string,
  action: GameAction,
  env: EngineEnv
): EngineResult<DrawChainState> {
  // The book's owner knows what was meant; the host steps in if the owner cannot.
  if (action.type === "draw_chain_judge") {
    const page = pageToJudge(state);
    if (!page) return reject("wrongPhase");
    if (actorId !== page.bookOwnerId && !env.actorIsHost) return reject("notYourTurn");
    return accept({
      ...state,
      verdicts: { ...state.verdicts, [page.key]: action.matched },
    });
  }

  if (!state.players.some((p) => p.userId === actorId)) {
    return reject("notPlayer");
  }

  if (action.type === "gallery_vote") {
    if (state.phase !== "gallery_vote") return reject("wrongPhase");
    const cast = castGalleryVote(
      state.gallery,
      state.votes,
      state.players,
      actorId,
      action.entryId
    );
    if (!cast.ok) return cast;
    const next = { ...state, votes: cast.state };
    return accept(
      everyoneVoted(next.gallery, next.votes, next.players) ? finishChain(next) : next
    );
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

function finishChain(state: DrawChainState): DrawChainState {
  return {
    ...state,
    step: state.step + 1,
    phase: "game_over",
    autoAdvanceAt: null,
    timerEndsAt: null,
  };
}

function galleryOf(books: readonly DrawChainBookView[]): GalleryEntry[] {
  return books.flatMap((book) =>
    book.entries.flatMap((entry, index) => {
      if (entry.kind !== "drawing") return [];
      if (!entry.strokes.some((s) => s.color !== ERASER_COLOR)) return [];
      const before = book.entries[index - 1];
      const text = before?.kind === "text" ? before : null;
      return [
        {
          id: `b${book.bookIndex}s${entry.step}`,
          artistUserId: entry.authorUserId,
          artistName: entry.authorName,
          prompt: text?.localized ?? null,
          promptText: text?.text ?? null,
          strokes: entry.strokes,
        },
      ];
    })
  );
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
    const pages = state.books[state.revealBookIndex]?.entries.length ?? 0;
    if (state.revealEntryIndex + 1 < pages) {
      return { ...state, step: state.step + 1, revealEntryIndex: state.revealEntryIndex + 1 };
    }
    if (state.revealBookIndex + 1 < state.books.length) {
      return {
        ...state,
        step: state.step + 1,
        revealBookIndex: state.revealBookIndex + 1,
        revealEntryIndex: 0,
      };
    }
    const gallery = galleryOf(state.books);
    if (gallery.length === 0) return finishChain(state);
    return {
      ...state,
      step: state.step + 1,
      phase: "gallery_vote",
      gallery,
      autoAdvanceAt: env.now + GALLERY_VOTE_MS,
      timerEndsAt: env.now + GALLERY_VOTE_MS,
    };
  }
  if (state.phase === "gallery_vote") return finishChain(state);
  return state;
}

/** A chain stored by an older release lacks the reveal and vote records. */
export function upgradeDrawChain(state: DrawChainState): DrawChainState {
  if (state.verdicts) return state;
  return {
    ...state,
    fallbackPrompts: (state.fallbackPrompts as unknown as string[]).map((text) => ({
      en: text,
      "zh-CN": text,
      de: text,
      id: text,
    })),
    // Books already on show stay open.
    revealEntryIndex: Math.max(0, (state.books[state.revealBookIndex]?.entries.length ?? 1) - 1),
    verdicts: {},
    gallery: [],
    votes: {},
  };
}
