/** The host-paced birthday trivia quiz. */
import type {
  GameAction,
  GameSeat,
  LeaderboardEntry,
} from "../../../../src/domain/gameViews.js";
import type { TriviaQuestionItem } from "../../../../src/domain/types.js";
import { accept, reject, type EngineEnv, type EngineResult } from "./common.js";

export interface TriviaState {
  kind: "trivia";
  step: number;
  phase: "question" | "reveal" | "game_over";
  players: GameSeat[];
  questions: TriviaQuestionItem[];
  index: number;
  /** userId → questionId → chosen options, ascending. */
  answers: Record<string, Record<string, number[]>>;
  autoAdvanceAt: number | null;
  timerEndsAt: number | null;
}

export const TRIVIA_POINTS = 10;

/** All correct options and nothing else; there are no partial points. */
export function isRightAnswer(
  question: TriviaQuestionItem,
  chosen: readonly number[] | undefined
): boolean {
  return (
    chosen?.length === question.correctIndexes.length &&
    question.correctIndexes.every((index) => chosen.includes(index))
  );
}

export function createTrivia(
  players: readonly GameSeat[],
  questions: readonly TriviaQuestionItem[]
): TriviaState {
  return {
    kind: "trivia",
    step: 1,
    phase: "question",
    players: [...players],
    questions: [...questions],
    index: 0,
    answers: {},
    autoAdvanceAt: null,
    timerEndsAt: null,
  };
}

function rank(players: readonly GameSeat[], score: (userId: string) => number): LeaderboardEntry[] {
  return players
    .map((p) => ({ userId: p.userId, name: p.name, score: score(p.userId) }))
    .sort((a, b) => b.score - a.score);
}

/** Only revealed questions count, so the board never leaks the current answer. */
export function triviaLeaderboard(state: TriviaState): LeaderboardEntry[] {
  const revealedCount = state.phase === "question" ? state.index : state.index + 1;
  const revealed = state.questions.slice(0, revealedCount);
  return rank(state.players, (userId) =>
    revealed.reduce(
      (sum, q) => sum + (isRightAnswer(q, state.answers[userId]?.[q.id]) ? TRIVIA_POINTS : 0),
      0
    )
  );
}

export function applyTriviaAction(
  state: TriviaState,
  actorId: string,
  action: GameAction
): EngineResult<TriviaState> {
  if (!state.players.some((p) => p.userId === actorId)) return reject("notPlayer");
  if (action.type !== "trivia_answer") return reject("invalidAction");
  if (state.phase !== "question") return reject("wrongPhase");
  const question = state.questions[state.index]!;
  if (state.answers[actorId]?.[question.id] !== undefined) return reject("alreadyDone");
  const chosen = [...new Set(action.optionIndexes)].sort((a, b) => a - b);
  if (chosen.length === 0 || chosen.some((i) => i < 0 || i >= question.options.en.length)) {
    return reject("invalidTarget");
  }
  if (!question.multiple && chosen.length > 1) return reject("invalidTarget");
  const answers = {
    ...state.answers,
    [actorId]: { ...state.answers[actorId], [question.id]: chosen },
  };
  const everyone = state.players.every((p) => answers[p.userId]?.[question.id] !== undefined);
  return accept({
    ...state,
    answers,
    ...(everyone ? { phase: "reveal" as const, step: state.step + 1 } : {}),
  });
}

/** Matches stored before multiple choice kept one number per question and answer. */
export function upgradeTrivia(state: TriviaState): TriviaState {
  type Stored = TriviaQuestionItem & { correctIndex?: number };
  const questions = (state.questions as Stored[]).map(({ correctIndex, ...question }) =>
    correctIndex === undefined
      ? question
      : { ...question, multiple: false, correctIndexes: [correctIndex] }
  );
  const answers = Object.fromEntries(
    Object.entries(state.answers).map(([userId, byQuestion]) => [
      userId,
      Object.fromEntries(
        Object.entries(byQuestion).map(([id, chosen]) => [id, [chosen].flat()])
      ),
    ])
  );
  return { ...state, questions, answers };
}

export function advanceTrivia(state: TriviaState, _env: EngineEnv): TriviaState {
  if (state.phase === "game_over") return state;
  if (state.phase === "question") return { ...state, phase: "reveal", step: state.step + 1 };
  const isLast = state.index + 1 >= state.questions.length;
  return {
    ...state,
    step: state.step + 1,
    ...(isLast ? { phase: "game_over" as const } : { phase: "question" as const, index: state.index + 1 }),
  };
}
