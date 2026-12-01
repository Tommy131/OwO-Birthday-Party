/** Icebreaker missions (self-reported) and the host-paced birthday trivia quiz. */
import type {
  GameAction,
  GameSeat,
  LeaderboardEntry,
} from "../../../../src/domain/gameViews.js";
import type { MissionCardItem, TriviaQuestionItem } from "../../../../src/domain/types.js";
import { accept, reject, type EngineEnv, type EngineResult } from "./common.js";

export interface MissionsState {
  kind: "missions";
  step: number;
  phase: "active" | "game_over";
  players: GameSeat[];
  /** Snapshot taken at start so editing the catalog mid-game cannot break a running match. */
  missions: MissionCardItem[];
  claimed: Record<string, string[]>;
  autoAdvanceAt: number | null;
  timerEndsAt: number | null;
}

export interface TriviaState {
  kind: "trivia";
  step: number;
  phase: "question" | "reveal" | "game_over";
  players: GameSeat[];
  questions: TriviaQuestionItem[];
  index: number;
  /** userId → questionId → chosen option. */
  answers: Record<string, Record<string, number>>;
  autoAdvanceAt: number | null;
  timerEndsAt: number | null;
}

export const TRIVIA_POINTS = 10;

export function createMissions(
  players: readonly GameSeat[],
  missions: readonly MissionCardItem[]
): MissionsState {
  return {
    kind: "missions",
    step: 1,
    phase: "active",
    players: [...players],
    missions: [...missions],
    claimed: {},
    autoAdvanceAt: null,
    timerEndsAt: null,
  };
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

export function missionsLeaderboard(state: MissionsState): LeaderboardEntry[] {
  const points = new Map(state.missions.map((m) => [m.id, m.points]));
  return rank(state.players, (userId) =>
    (state.claimed[userId] ?? []).reduce((sum, id) => sum + (points.get(id) ?? 0), 0)
  );
}

/** Only revealed questions count, so the board never leaks the current answer. */
export function triviaLeaderboard(state: TriviaState): LeaderboardEntry[] {
  const revealedCount = state.phase === "question" ? state.index : state.index + 1;
  const revealed = state.questions.slice(0, revealedCount);
  return rank(state.players, (userId) =>
    revealed.reduce(
      (sum, q) => sum + (state.answers[userId]?.[q.id] === q.correctIndex ? TRIVIA_POINTS : 0),
      0
    )
  );
}

export function applyMissionsAction(
  state: MissionsState,
  actorId: string,
  action: GameAction
): EngineResult<MissionsState> {
  if (!state.players.some((p) => p.userId === actorId)) return reject("notPlayer");
  if (action.type !== "mission_toggle") return reject("invalidAction");
  if (state.phase !== "active") return reject("wrongPhase");
  if (!state.missions.some((m) => m.id === action.missionId)) return reject("invalidTarget");
  const mine = state.claimed[actorId] ?? [];
  const next = mine.includes(action.missionId)
    ? mine.filter((id) => id !== action.missionId)
    : [...mine, action.missionId];
  return accept({ ...state, claimed: { ...state.claimed, [actorId]: next } });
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
  if (action.optionIndex < 0 || action.optionIndex >= question.options.en.length) {
    return reject("invalidTarget");
  }
  const answers = {
    ...state.answers,
    [actorId]: { ...state.answers[actorId], [question.id]: action.optionIndex },
  };
  const everyone = state.players.every((p) => answers[p.userId]?.[question.id] !== undefined);
  return accept({
    ...state,
    answers,
    ...(everyone ? { phase: "reveal" as const, step: state.step + 1 } : {}),
  });
}

export function advanceMissions(state: MissionsState, _env: EngineEnv): MissionsState {
  return state.phase === "active" ? { ...state, phase: "game_over", step: state.step + 1 } : state;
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
