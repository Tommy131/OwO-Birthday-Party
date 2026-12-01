/** Shared icebreaker goals and the host-paced birthday trivia quiz. */
import type {
  GameAction,
  GameSeat,
  LeaderboardEntry,
} from "../../../../src/domain/gameViews.js";
import type {
  MissionCardItem,
  MissionGoalKind,
  TriviaQuestionItem,
} from "../../../../src/domain/types.js";
import { accept, reject, type EngineEnv, type EngineResult } from "./common.js";

export interface MissionsState {
  kind: "missions";
  step: number;
  phase: "active" | "game_over";
  players: GameSeat[];
  /** Snapshot taken at start so editing the catalog mid-game cannot break a running match. */
  missions: MissionCardItem[];
  /** Legacy snapshots only: goals without a kind were completed by everybody tapping a button. */
  submissions: Record<string, string[]>;
  completed: string[];
  /** Photo goals: players the server counted from photo tags, per goal. Derived by reconcile. */
  coverage: Record<string, string[]>;
  /** Text goals: the accepted wish or word of every player, in submission order. */
  texts: Record<string, Array<{ userId: string; text: string }>>;
  /** Countdown goals: players who said they are ready. */
  ready: Record<string, string[]>;
  /** Countdown goals: epoch ms at which the running countdown ends. */
  countdownEndsAt: Record<string, number>;
  /** Players that were seated when a goal completed; only they score for it. */
  awardedTo: Record<string, string[]>;
  autoAdvanceAt: number | null;
  timerEndsAt: number | null;
}

/** What the photo wall tells the engine; the engine never reads the photo store itself. */
export interface MissionEvidence {
  photos: ReadonlyArray<{ authorId: string; participantIds: readonly string[] }>;
}

export const COUNTDOWN_MS = 5000;
export const WISH_LENGTH = { min: 3, max: 140 } as const;
const WORD_PATTERN = /^[A-Za-z][A-Za-z'-]{1,19}$/;
const MIN_TRIO = 3;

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
    submissions: {},
    completed: [],
    coverage: {},
    texts: {},
    ready: {},
    countdownEndsAt: {},
    awardedTo: {},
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
  const s = withDefaults(state);
  const points = new Map(s.missions.map((m) => [m.id, m.points]));
  return rank(s.players, (userId) =>
    s.completed.reduce((sum, id) => {
      const earners = s.awardedTo[id] ?? s.submissions[id] ?? [];
      return earners.includes(userId) ? sum + (points.get(id) ?? 0) : sum;
    }, 0)
  );
}

/** Snapshots from older releases lack the evidence fields; every entry point normalizes first. */
export function withDefaults(state: MissionsState): MissionsState {
  return {
    ...state,
    submissions: state.submissions ?? {},
    coverage: state.coverage ?? {},
    texts: state.texts ?? {},
    ready: state.ready ?? {},
    countdownEndsAt: state.countdownEndsAt ?? {},
    awardedTo: state.awardedTo ?? {},
  };
}

export function goalKind(mission: MissionCardItem): MissionGoalKind | null {
  return mission.kind && mission.kind !== "team" ? mission.kind : null;
}

/** Players the server currently counts as done for one goal. */
export function missionDoneBy(state: MissionsState, mission: MissionCardItem): string[] {
  const s = withDefaults(state);
  const seated = new Set(s.players.map((p) => p.userId));
  const keep = (ids: readonly string[]) => ids.filter((id) => seated.has(id));
  switch (goalKind(mission)) {
    case "photo_cover":
    case "photo_trio":
      return keep(s.coverage[mission.id] ?? []);
    case "text_wish":
    case "text_word":
      return keep((s.texts[mission.id] ?? []).map((t) => t.userId));
    case "ready_countdown":
      return keep(s.ready[mission.id] ?? []);
    default:
      return keep(s.submissions[mission.id] ?? []);
  }
}

export function missionProgress(state: MissionsState, missionId: string) {
  const mission = state.missions.find((m) => m.id === missionId);
  return {
    submitted: mission ? missionDoneBy(state, mission).length : 0,
    total: state.players.length,
  };
}

function normalizeText(raw: string): string {
  return raw.normalize("NFKC").replace(/\s+/g, " ").trim();
}

/** Returns the cleaned text, or `null` when it cannot be accepted. */
function checkText(kind: "text_wish" | "text_word", raw: string): string | null {
  const text = normalizeText(raw);
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(text)) return null;
  if (kind === "text_word") return WORD_PATTERN.test(text) ? text : null;
  const latinLetters = (text.match(/[A-Za-z]/g) ?? []).length;
  if (text.length < WISH_LENGTH.min || text.length > WISH_LENGTH.max || latinLetters < 3) {
    return null;
  }
  return text;
}

/**
 * Players that appear on photos, as far as the uploaders tagged them. A "trio" photo needs at
 * least three distinct seated players, uploader included.
 */
export function photoCoverage(
  kind: "photo_cover" | "photo_trio",
  players: readonly GameSeat[],
  evidence: MissionEvidence
): string[] {
  const seated = new Set(players.map((p) => p.userId));
  const covered = new Set<string>();
  for (const photo of evidence.photos) {
    const ids = [...new Set([photo.authorId, ...photo.participantIds])].filter((id) =>
      seated.has(id)
    );
    if (kind === "photo_trio" && ids.length < MIN_TRIO) continue;
    for (const id of ids) covered.add(id);
  }
  return [...covered];
}

function sameIds(a: readonly string[] | undefined, b: readonly string[]): boolean {
  return a !== undefined && a.length === b.length && a.every((id, i) => id === b[i]);
}

/**
 * Re-derives every goal from the evidence on record. This is the only place a goal completes, so
 * no player action can mark one done directly. `evidence: null` keeps the stored photo coverage.
 * Returns the same object when nothing changed.
 */
export function reconcileMissions(
  state: MissionsState,
  evidence: MissionEvidence | null,
  now: number
): MissionsState {
  if (state.phase !== "active") return state;
  const base = withDefaults(state);
  const everyone = base.players.map((p) => p.userId);
  const coverage = { ...base.coverage };
  const countdownEndsAt = { ...base.countdownEndsAt };
  const completed = [...base.completed];
  const awardedTo = { ...base.awardedTo };
  let changed = false;

  for (const mission of base.missions) {
    const kind = goalKind(mission);
    if (completed.includes(mission.id) || kind === null) continue;

    if ((kind === "photo_cover" || kind === "photo_trio") && evidence) {
      const covered = photoCoverage(kind, base.players, evidence).sort();
      if (!sameIds(coverage[mission.id], covered)) {
        coverage[mission.id] = covered;
        changed = true;
      }
    }

    const done = new Set(missionDoneBy({ ...base, coverage }, mission));
    const everyoneDone = everyone.length > 0 && everyone.every((id) => done.has(id));

    if (kind === "ready_countdown") {
      const endsAt = countdownEndsAt[mission.id];
      if (!everyoneDone && endsAt !== undefined) {
        delete countdownEndsAt[mission.id];
        changed = true;
        continue;
      }
      if (everyoneDone && endsAt === undefined) {
        countdownEndsAt[mission.id] = now + COUNTDOWN_MS;
        changed = true;
        continue;
      }
      if (!everyoneDone || endsAt === undefined || endsAt > now) continue;
    } else if (!everyoneDone) {
      continue;
    }

    completed.push(mission.id);
    awardedTo[mission.id] = everyone;
    delete countdownEndsAt[mission.id];
    changed = true;
  }

  const pending = Object.values(countdownEndsAt);
  const autoAdvanceAt = pending.length > 0 ? Math.min(...pending) : null;
  if (!changed && autoAdvanceAt === state.autoAdvanceAt) return state;
  return {
    ...base,
    coverage,
    countdownEndsAt,
    completed,
    awardedTo,
    autoAdvanceAt,
    step: completed.length !== base.completed.length ? base.step + 1 : base.step,
  };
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
  action: GameAction,
  now = Date.now()
): EngineResult<MissionsState> {
  const base = withDefaults(state);
  if (!base.players.some((p) => p.userId === actorId)) return reject("notPlayer");
  if (
    action.type !== "mission_submit" &&
    action.type !== "mission_text" &&
    action.type !== "mission_ready"
  ) {
    return reject("invalidAction");
  }
  if (base.phase !== "active") return reject("wrongPhase");
  const mission = base.missions.find((m) => m.id === action.missionId);
  if (!mission) return reject("invalidTarget");
  if (base.completed.includes(mission.id)) return reject("alreadyDone");
  const kind = goalKind(mission);

  if (action.type === "mission_submit") {
    // Self-reported completion only exists for goals of older snapshots.
    if (kind !== null) return reject("invalidAction");
    const submitted = base.submissions[mission.id] ?? [];
    if (submitted.includes(actorId)) return reject("alreadyDone");
    const legacy = legacySubmit(base, mission.id, [...submitted, actorId]);
    return accept(legacy);
  }

  if (action.type === "mission_text") {
    if (kind !== "text_wish" && kind !== "text_word") return reject("invalidAction");
    const text = checkText(kind, action.text);
    if (text === null) return reject("invalidText");
    const entries = base.texts[mission.id] ?? [];
    if (entries.some((e) => e.userId === actorId)) return reject("alreadyDone");
    const key = text.toLowerCase();
    if (entries.some((e) => e.text.toLowerCase() === key)) return reject("duplicateText");
    const next = {
      ...base,
      texts: { ...base.texts, [mission.id]: [...entries, { userId: actorId, text }] },
    };
    return accept(reconcileMissions(next, null, now));
  }

  if (kind !== "ready_countdown") return reject("invalidAction");
  const ready = base.ready[mission.id] ?? [];
  if (ready.includes(actorId) === action.ready) return accept(base);
  const nextReady = action.ready ? [...ready, actorId] : ready.filter((id) => id !== actorId);
  const next = { ...base, ready: { ...base.ready, [mission.id]: nextReady } };
  return accept(reconcileMissions(next, null, now));
}

/** Old snapshots: a goal completed once every seated player had tapped it. */
function legacySubmit(state: MissionsState, missionId: string, submitted: string[]): MissionsState {
  const done = state.players.every((p) => submitted.includes(p.userId));
  return {
    ...state,
    submissions: { ...state.submissions, [missionId]: submitted },
    completed: done ? [...state.completed, missionId] : state.completed,
    awardedTo: done ? { ...state.awardedTo, [missionId]: submitted } : state.awardedTo,
    step: done ? state.step + 1 : state.step,
  };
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

/**
 * A due countdown completes its goal (the sweep calls this when `autoAdvanceAt` passes);
 * any other call is the host ending the missions round.
 */
export function advanceMissions(state: MissionsState, env: EngineEnv): MissionsState {
  if (state.phase !== "active") return state;
  const base = withDefaults(state);
  if (base.autoAdvanceAt !== null && base.autoAdvanceAt <= env.now) {
    return reconcileMissions(base, null, env.now);
  }
  return { ...base, phase: "game_over", autoAdvanceAt: null, step: base.step + 1 };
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
