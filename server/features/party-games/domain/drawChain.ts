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

/** The reveal runs by itself; every page first keeps the room guessing for a moment. */
export const REVEAL_SUSPENSE_MS = 2_500;

export interface RevealPace {
  promptMs: number;
  drawingMs: number;
  /** How long everybody has to say whether a guess was right; silence is an abstention. */
  voteMs: number;
  resultMs: number;
}

export const NORMAL_PACE: RevealPace = {
  promptMs: 4_000,
  drawingMs: 6_000,
  voteMs: 20_000,
  resultMs: 4_000,
};
/** A big table has many books, so each page stays shorter. */
export const QUICK_PACE: RevealPace = {
  promptMs: 3_000,
  drawingMs: 4_500,
  voteMs: 12_000,
  resultMs: 3_000,
};
const QUICK_FROM_PLAYERS = 7;

export function revealPace(playerCount: number): RevealPace {
  return playerCount >= QUICK_FROM_PLAYERS ? QUICK_PACE : NORMAL_PACE;
}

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
  /** `bookIndex:step` → userId → did this guess get it right? */
  judgeVotes: Record<string, Record<string, boolean>>;
  /** The vote on the guess currently on show has closed. */
  judgeClosed: boolean;
  /** The majority's answer; a tie or no vote at all decides nothing. */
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
    judgeVotes: {},
    judgeClosed: false,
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
      judgeClosed: false,
      ...pageTimer(books, 0, 0, state.players.length, env.now),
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

/** The page on show, if it is a guess the room has to judge. */
export function pageToJudge(state: DrawChainState): string | null {
  if (state.phase !== "reveal") return null;
  const book = state.books[state.revealBookIndex];
  const entry = book?.entries[state.revealEntryIndex];
  if (!book || !entry || entry.kind !== "text" || entry.step === 1) return null;
  return `${book.bookIndex}:${entry.step}`;
}

function pageTimer(
  books: readonly DrawChainBookView[],
  bookIndex: number,
  entryIndex: number,
  playerCount: number,
  now: number
): { autoAdvanceAt: number; timerEndsAt: number | null } {
  const entry = books[bookIndex]?.entries[entryIndex];
  const judged = entry?.kind === "text" && entry.step > 1;
  const pace = revealPace(playerCount);
  const shown = entry?.kind === "drawing" ? pace.drawingMs : pace.promptMs;
  const until = now + REVEAL_SUSPENSE_MS + (judged ? pace.voteMs : shown);
  // Only a vote has a deadline worth showing.
  return { autoAdvanceAt: until, timerEndsAt: judged ? until : null };
}

/** Everybody except whoever wrote the guess on show: nobody marks their own answer. */
export function judgesOf(state: DrawChainState): string[] {
  if (!pageToJudge(state)) return [];
  const author = state.books[state.revealBookIndex]?.entries[state.revealEntryIndex]?.authorUserId;
  return state.players.map((p) => p.userId).filter((id) => id !== author);
}

/** Counts the room's answer and keeps it on screen for a moment. */
function closeJudging(state: DrawChainState, key: string, env: EngineEnv): DrawChainState {
  const answers = Object.values(state.judgeVotes[key] ?? {});
  const yes = answers.filter(Boolean).length;
  const no = answers.length - yes;
  return {
    ...state,
    step: state.step + 1,
    judgeClosed: true,
    verdicts: yes === no ? state.verdicts : { ...state.verdicts, [key]: yes > no },
    autoAdvanceAt: env.now + revealPace(state.players.length).resultMs,
    timerEndsAt: null,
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

  if (action.type === "draw_chain_judge") {
    const key = pageToJudge(state);
    if (!key || state.judgeClosed) return reject("wrongPhase");
    const judges = judgesOf(state);
    if (!judges.includes(actorId)) return reject("notYourTurn");
    const answers = { ...state.judgeVotes[key], [actorId]: action.matched };
    const next = { ...state, judgeVotes: { ...state.judgeVotes, [key]: answers } };
    const everyone = judges.every((id) => answers[id] !== undefined);
    return accept(everyone ? closeJudging(next, key, env) : next);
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

/** From the last page (or an early stop) on to the vote for the best drawing. */
function closeReveal(state: DrawChainState, env: EngineEnv): DrawChainState {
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

/** The host may cut the evening's story short, but never over an open vote. */
export function endChainReveal(state: DrawChainState, env: EngineEnv): DrawChainState | null {
  if (state.phase !== "reveal" || (pageToJudge(state) && !state.judgeClosed)) return null;
  return closeReveal(state, env);
}

export interface UntranslatedText {
  bookIndex: number;
  step: number;
  text: string;
  authorUserId: string;
}

/** The sentences players typed in the step that just ended. */
export function typedTexts(state: DrawChainState, step: number): UntranslatedText[] {
  return state.books.flatMap((book) =>
    book.entries.flatMap((entry) =>
      entry.kind === "text" && entry.step === step && !entry.localized && entry.text !== "..."
        ? [
            {
              bookIndex: book.bookIndex,
              step,
              text: entry.text,
              authorUserId: entry.authorUserId,
            },
          ]
        : []
    )
  );
}

/** Attaches a translation to one sentence; missing languages keep the original. */
export function withTranslation(
  state: DrawChainState,
  target: UntranslatedText,
  texts: Partial<LocalizedTextMap>
): DrawChainState {
  const localized: LocalizedTextMap = {
    en: texts.en ?? target.text,
    "zh-CN": texts["zh-CN"] ?? target.text,
    de: texts.de ?? target.text,
    id: texts.id ?? target.text,
  };
  return {
    ...state,
    books: state.books.map((book) =>
      book.bookIndex !== target.bookIndex
        ? book
        : {
            ...book,
            entries: book.entries.map((entry) =>
              entry.kind === "text" && entry.step === target.step && entry.text === target.text
                ? { ...entry, localized, translated: true }
                : entry
            ),
          }
    ),
  };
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
    const key = pageToJudge(state);
    if (key && !state.judgeClosed) return closeJudging(state, key, env);

    const pages = state.books[state.revealBookIndex]?.entries.length ?? 0;
    const sameBook = state.revealEntryIndex + 1 < pages;
    if (sameBook || state.revealBookIndex + 1 < state.books.length) {
      const bookIndex = sameBook ? state.revealBookIndex : state.revealBookIndex + 1;
      const entryIndex = sameBook ? state.revealEntryIndex + 1 : 0;
      return {
        ...state,
        step: state.step + 1,
        revealBookIndex: bookIndex,
        revealEntryIndex: entryIndex,
        judgeClosed: false,
        ...pageTimer(state.books, bookIndex, entryIndex, state.players.length, env.now),
      };
    }
    return closeReveal(state, env);
  }
  if (state.phase === "gallery_vote") return finishChain(state);
  return state;
}

/** A chain stored by an older release lacks the reveal and vote records. */
export function upgradeDrawChain(state: DrawChainState): DrawChainState {
  if (state.judgeVotes) return state;
  // A reveal that was waiting for the host's tap starts moving by itself.
  const resume = state.phase === "reveal" ? { autoAdvanceAt: 1 } : {};
  if (state.verdicts) return { ...state, judgeVotes: {}, judgeClosed: false, ...resume };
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
    judgeVotes: {},
    judgeClosed: false,
    verdicts: {},
    gallery: [],
    votes: {},
    ...resume,
  };
}
