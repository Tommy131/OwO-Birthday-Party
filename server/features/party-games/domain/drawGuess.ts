/**
 * Pure deterministic state machine for Draw & Guess. Zero IO.
 *
 * choosing → drawing → round_reveal → … → gallery_vote → game_over. Every guesser may solve the
 * word until the time is up; players score for themselves.
 */
import {
  applyCanvasOp,
  ERASER_COLOR,
  type CanvasOp,
  type DrawingStroke,
} from "../../../../src/domain/drawing.js";
import type {
  DrawGuessPhase,
  DrawGuessRoundSummary,
  DrawGuessSolver,
  GameAction,
  GameSeat,
} from "../../../../src/domain/gameViews.js";
import type { LocalizedTextMap } from "../../../../src/domain/types.js";
import { accept, reject, shuffle, type EngineEnv, type EngineResult } from "./common.js";
import {
  castGalleryVote,
  everyoneVoted,
  GALLERY_VOTE_MS,
  type GalleryEntry,
  type GalleryVotes,
} from "./gallery.js";
import { isCloseGuess, isCorrectGuess } from "./guessText.js";

export { isCorrectGuess, normalizeGuessText } from "./guessText.js";

export const DRAW_GUESS_REVEAL_MS = 8_000;
export const DRAW_GUESS_CHOOSE_MS = 15_000;
export const WORD_CHOICES = 3;
/** A correct guess is worth this much, plus up to the same again for being quick. */
export const GUESS_BASE_POINTS = 50;
const LAST_SECOND_MS = 5_000;
const MAX_GUESSES_LOG = 60;
/** One turn per seat, up to the most players the game takes. */
const MAX_ROUNDS = 15;

export interface DrawGuessWordItem {
  id: string;
  category: LocalizedTextMap;
  word: LocalizedTextMap;
  aliases?: string[] | undefined;
}

export interface DrawGuessLogEntry {
  id: string;
  userId: string;
  name: string;
  text: string;
  correct: boolean;
  /** One letter off; only its author may see it. */
  close: boolean;
  createdAt: string;
}

/** What each player did over the match; the awards are read from it. */
export interface DrawGuessStats {
  attempts: number;
  correct: number;
  first: number;
  wrong: number;
  close: number;
  lastSecond: number;
  /** Undo and clear, while drawing. */
  edits: number;
  strokes: number;
  colors: string[];
  drawn: number;
  /** Over all own drawings: how many could have guessed, and how many did. */
  drawnGuessers: number;
  drawnSolved: number;
  unsolvedDrawings: number;
}

export interface DrawGuessState {
  kind: "draw_guess";
  step: number;
  phase: DrawGuessPhase;
  round: number;
  totalRounds: number;
  drawerOrder: string[];
  players: GameSeat[];
  /** Words not drawn yet come first. */
  wordPool: DrawGuessWordItem[];
  choices: DrawGuessWordItem[];
  currentWord: DrawGuessWordItem;
  strokes: DrawingStroke[];
  guesses: DrawGuessLogEntry[];
  solvers: DrawGuessSolver[];
  history: DrawGuessRoundSummary[];
  scores: Record<string, number>;
  stats: Record<string, DrawGuessStats>;
  gallery: GalleryEntry[];
  votes: GalleryVotes;
  roundSeconds: number;
  autoAdvanceAt: number | null;
  timerEndsAt: number | null;
}

export function currentDrawerId(state: DrawGuessState): string {
  const index = (state.round - 1) % Math.max(1, state.drawerOrder.length);
  return state.drawerOrder[index] ?? state.players[0]?.userId ?? "";
}

export function emptyStats(): DrawGuessStats {
  return {
    attempts: 0,
    correct: 0,
    first: 0,
    wrong: 0,
    close: 0,
    lastSecond: 0,
    edits: 0,
    strokes: 0,
    colors: [],
    drawn: 0,
    drawnGuessers: 0,
    drawnSolved: 0,
    unsolvedDrawings: 0,
  };
}

function bumpStats(
  stats: Record<string, DrawGuessStats>,
  userId: string,
  change: (current: DrawGuessStats) => Partial<DrawGuessStats>
): Record<string, DrawGuessStats> {
  const current = stats[userId] ?? emptyStats();
  return { ...stats, [userId]: { ...current, ...change(current) } };
}

function timed(env: EngineEnv, ms: number) {
  return { autoAdvanceAt: env.now + ms, timerEndsAt: env.now + ms };
}

/** The words on offer move to the back, so passed-over ones come around again last. */
function offerWords(pool: readonly DrawGuessWordItem[]): {
  choices: DrawGuessWordItem[];
  wordPool: DrawGuessWordItem[];
} {
  const choices = pool.slice(0, WORD_CHOICES);
  return { choices, wordPool: [...pool.slice(choices.length), ...choices] };
}

export function createDrawGuess(
  seats: readonly GameSeat[],
  words: readonly DrawGuessWordItem[],
  env: EngineEnv,
  roundSeconds: number
): DrawGuessState {
  const ids = shuffle(seats, env.rng).map((s) => s.userId);
  // Small groups draw twice, otherwise the match is over after a couple of turns.
  const drawerOrder = ids.length <= 3 ? [...ids, ...ids] : ids.slice(0, MAX_ROUNDS);
  const offer = offerWords(shuffle(words, env.rng));

  return {
    kind: "draw_guess",
    step: 1,
    phase: "choosing",
    round: 1,
    totalRounds: Math.max(1, drawerOrder.length),
    drawerOrder,
    players: [...seats],
    ...offer,
    currentWord: offer.choices[0]!,
    strokes: [],
    guesses: [],
    solvers: [],
    history: [],
    scores: Object.fromEntries(seats.map((s) => [s.userId, 0])),
    stats: {},
    gallery: [],
    votes: {},
    roundSeconds: Math.max(15, roundSeconds),
    ...timed(env, DRAW_GUESS_CHOOSE_MS),
  };
}

function startDrawing(
  state: DrawGuessState,
  word: DrawGuessWordItem,
  env: EngineEnv
): DrawGuessState {
  return {
    ...state,
    step: state.step + 1,
    phase: "drawing",
    currentWord: word,
    choices: [],
    ...timed(env, state.roundSeconds * 1000),
  };
}

/** Closes the turn: pays the drawer, records the drawing and shows the answer. */
function finishRound(state: DrawGuessState, env: EngineEnv): DrawGuessState {
  const drawerId = currentDrawerId(state);
  const drawerName = state.players.find((p) => p.userId === drawerId)?.name ?? "";
  const guessers = Math.max(1, state.players.length - 1);
  const earned = state.solvers.reduce((sum, s) => sum + s.points, 0);
  // The average over everybody who could guess: more solvers, more points for the artist.
  const drawerPoints = Math.round(earned / guessers);
  const painted = state.strokes.filter((s) => s.color !== ERASER_COLOR);

  const stats = bumpStats(state.stats, drawerId, (s) => ({
    drawn: s.drawn + 1,
    drawnGuessers: s.drawnGuessers + guessers,
    drawnSolved: s.drawnSolved + state.solvers.length,
    unsolvedDrawings:
      s.unsolvedDrawings + (painted.length > 0 && state.solvers.length === 0 ? 1 : 0),
    strokes: s.strokes + painted.length,
    colors: [...new Set([...s.colors, ...painted.map((p) => p.color)])],
  }));

  return {
    ...state,
    step: state.step + 1,
    phase: "round_reveal",
    scores: { ...state.scores, [drawerId]: (state.scores[drawerId] ?? 0) + drawerPoints },
    stats,
    history: [
      ...state.history,
      {
        round: state.round,
        drawerUserId: drawerId,
        drawerName,
        word: state.currentWord.word,
        solvers: state.solvers,
        drawerPoints,
      },
    ],
    gallery:
      painted.length > 0
        ? [
            ...state.gallery,
            {
              id: `r${state.round}`,
              artistUserId: drawerId,
              artistName: drawerName,
              prompt: state.currentWord.word,
              promptText: null,
              strokes: state.strokes,
            },
          ]
        : state.gallery,
    ...timed(env, DRAW_GUESS_REVEAL_MS),
  };
}

function finishMatch(state: DrawGuessState): DrawGuessState {
  return {
    ...state,
    step: state.step + 1,
    phase: "game_over",
    autoAdvanceAt: null,
    timerEndsAt: null,
  };
}

function submitGuess(
  state: DrawGuessState,
  actorId: string,
  raw: string,
  env: EngineEnv
): EngineResult<DrawGuessState> {
  if (state.phase !== "drawing") return reject("wrongPhase");
  const player = state.players.find((p) => p.userId === actorId);
  if (!player) return reject("notPlayer");
  if (actorId === currentDrawerId(state)) return reject("invalidAction");
  // Whoever knows the word must not be able to type it into the chat.
  if (state.solvers.some((s) => s.userId === actorId)) return reject("alreadyDone");

  const text = raw.trim();
  if (!text || text.length > 100) return reject("invalidText");

  const correct = isCorrectGuess(text, state.currentWord);
  const close = !correct && isCloseGuess(text, state.currentWord);
  const guesses = [
    ...state.guesses,
    {
      id: `g-${state.round}-${state.guesses.length + 1}-${env.now}`,
      userId: actorId,
      name: player.name,
      text,
      correct,
      close,
      createdAt: new Date(env.now).toISOString(),
    },
  ].slice(-MAX_GUESSES_LOG);

  if (!correct) {
    const stats = bumpStats(state.stats, actorId, (s) => ({
      attempts: s.attempts + 1,
      wrong: s.wrong + 1,
      close: s.close + (close ? 1 : 0),
    }));
    return accept({ ...state, guesses, stats });
  }

  const duration = state.roundSeconds * 1000;
  const left = Math.max(0, Math.min(duration, (state.timerEndsAt ?? env.now) - env.now));
  const points = GUESS_BASE_POINTS + Math.floor((GUESS_BASE_POINTS * left) / duration);
  const stats = bumpStats(state.stats, actorId, (s) => ({
    attempts: s.attempts + 1,
    correct: s.correct + 1,
    first: s.first + (state.solvers.length === 0 ? 1 : 0),
    lastSecond: s.lastSecond + (left <= LAST_SECOND_MS ? 1 : 0),
  }));
  const next: DrawGuessState = {
    ...state,
    guesses,
    stats,
    solvers: [...state.solvers, { userId: actorId, name: player.name, points }],
    scores: { ...state.scores, [actorId]: (state.scores[actorId] ?? 0) + points },
  };
  const allSolved = next.solvers.length >= next.players.length - 1;
  return accept(allSolved ? finishRound(next, env) : next);
}

export function applyDrawGuessAction(
  state: DrawGuessState,
  actorId: string,
  action: GameAction,
  env: EngineEnv
): EngineResult<DrawGuessState> {
  if (action.type === "draw_guess_submit") return submitGuess(state, actorId, action.text, env);

  if (action.type === "draw_guess_choose") {
    if (state.phase !== "choosing") return reject("wrongPhase");
    if (actorId !== currentDrawerId(state)) return reject("notYourTurn");
    const word = state.choices[action.index];
    if (!word) return reject("invalidTarget");
    return accept(startDrawing(state, word, env));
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
      everyoneVoted(next.gallery, next.votes, next.players) ? finishMatch(next) : next
    );
  }

  return reject("invalidAction");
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
    stats:
      op.op === "upsert_stroke"
        ? state.stats
        : bumpStats(state.stats, actorId, (s) => ({ edits: s.edits + 1 })),
  });
}

export function advanceDrawGuess(state: DrawGuessState, env: EngineEnv): DrawGuessState {
  switch (state.phase) {
    case "choosing":
      return startDrawing(state, state.choices[0] ?? state.currentWord, env);
    case "drawing":
      return finishRound(state, env);
    case "round_reveal": {
      if (state.round >= state.totalRounds) {
        return state.gallery.length > 0
          ? {
              ...state,
              step: state.step + 1,
              phase: "gallery_vote",
              ...timed(env, GALLERY_VOTE_MS),
            }
          : finishMatch(state);
      }
      const offer = offerWords(state.wordPool);
      return {
        ...state,
        step: state.step + 1,
        phase: "choosing",
        round: state.round + 1,
        ...offer,
        currentWord: offer.choices[0]!,
        strokes: [],
        guesses: [],
        solvers: [],
        ...timed(env, DRAW_GUESS_CHOOSE_MS),
      };
    }
    case "gallery_vote":
      return finishMatch(state);
    default:
      return state;
  }
}

/** A match stored by an older release lacks the per-player records; it continues from zero. */
export function upgradeDrawGuess(state: DrawGuessState): DrawGuessState {
  if (state.scores) return state;
  return {
    ...state,
    scores: {},
    stats: {},
    solvers: [],
    choices: [],
    gallery: [],
    votes: {},
    guesses: [],
    history: [],
  };
}
