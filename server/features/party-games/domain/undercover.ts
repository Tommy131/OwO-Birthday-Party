/**
 * Deterministic "Who is the Undercover?" rules.
 *
 * Players only learn their word, never their side. Each round: speak in turn, then vote in
 * secret; a first tie gets one revote, a second tie eliminates nobody. Civilians win when no
 * undercover is left; the undercover side wins only when all civilians are eliminated or 1 civilian
 * and 1 undercover remain.
 */
import type {
  GameAction,
  GameLogEntry,
  GameSeat,
  UndercoverPhase,
  UndercoverRole,
  VoteResult,
} from "../../../../src/domain/gameViews.js";
import { DEFAULT_SPEECH_SECONDS, MIN_SPEECH_SECONDS } from "../../../../src/domain/gameViews.js";
import type { LocalizedTextMap } from "../../../../src/domain/types.js";
import {
  accept,
  appendLog,
  namesOf,
  reject,
  settleElection,
  shuffle,
  type EngineEnv,
  type EngineResult,
} from "./common.js";

export interface WordPair {
  id: string;
  category: string;
  civilian: LocalizedTextMap;
  undercover: LocalizedTextMap;
  why?: LocalizedTextMap | undefined;
  origin?: LocalizedTextMap | undefined;
  sourceUrl?: string | undefined;
}

export interface UndercoverPlayer extends GameSeat {
  role: UndercoverRole;
  alive: boolean;
  seen: boolean;
  clues: Array<{ round: number; text: string }>;
}

export interface UndercoverState {
  kind: "undercover";
  step: number;
  round: number;
  phase: UndercoverPhase;
  wordPair: WordPair;
  players: UndercoverPlayer[];
  turnOrder: string[];
  turnIndex: number;
  votes: Record<string, string>;
  voteRound: number;
  voteCandidateIds: string[] | null;
  lastVote: VoteResult | null;
  lastEliminated: { userId: string; role: UndercoverRole } | null;
  winner: UndercoverRole | null;
  log: GameLogEntry[];
  speechMs: number;
  minSpeechMs: number;
  turnStartedAt: number | null;
  autoAdvanceAt: number | null;
  timerEndsAt: number | null;
}

export const MAX_CLUE_LENGTH = 160;

export function undercoverCountFor(playerCount: number): number {
  if (playerCount >= 11) return 3;
  return playerCount >= 7 ? 2 : 1;
}

export function createUndercover(
  seats: readonly GameSeat[],
  wordPair: WordPair,
  env: EngineEnv,
  speechSeconds: number = DEFAULT_SPEECH_SECONDS
): UndercoverState {
  const spies = new Set(
    shuffle(
      seats.map((s) => s.userId),
      env.rng
    ).slice(0, undercoverCountFor(seats.length))
  );
  return {
    kind: "undercover",
    step: 1,
    round: 1,
    phase: "peek",
    wordPair,
    players: seats.map((seat) => ({
      ...seat,
      role: spies.has(seat.userId) ? "undercover" : "civilian",
      alive: true,
      seen: false,
      clues: [],
    })),
    turnOrder: [],
    turnIndex: 0,
    votes: {},
    voteRound: 1,
    voteCandidateIds: null,
    lastVote: null,
    lastEliminated: null,
    winner: null,
    log: [],
    speechMs: speechSeconds * 1000,
    minSpeechMs: env.minSpeechMs ?? MIN_SPEECH_SECONDS * 1000,
    turnStartedAt: null,
    autoAdvanceAt: null,
    timerEndsAt: null,
  };
}

function enterPhase(state: UndercoverState, phase: UndercoverPhase, env: EngineEnv): UndercoverState {
  const deadline = phase === "clue" ? env.now + state.speechMs : null;
  return {
    ...state,
    phase,
    step: state.step + 1,
    turnStartedAt: phase === "clue" ? env.now : null,
    timerEndsAt: deadline,
    autoAdvanceAt: deadline,
  };
}

/** Speaking order follows the seats and starts one seat further every round. */
function startClueRound(state: UndercoverState, round: number, env: EngineEnv): UndercoverState {
  const alive = state.players.filter((p) => p.alive).map((p) => p.userId);
  const offset = (round - 1) % alive.length;
  return enterPhase(
    {
      ...state,
      round,
      turnOrder: [...alive.slice(offset), ...alive.slice(0, offset)],
      turnIndex: 0,
      votes: {},
      voteRound: 1,
      voteCandidateIds: null,
    },
    "clue",
    env
  );
}

function nextSpeaker(state: UndercoverState, env: EngineEnv): UndercoverState {
  const turnIndex = state.turnIndex + 1;
  return turnIndex >= state.turnOrder.length
    ? enterPhase({ ...state, turnIndex }, "vote", env)
    : enterPhase({ ...state, turnIndex }, "clue", env);
}

function resolveVote(state: UndercoverState, env: EngineEnv): UndercoverState {
  const { result, runoffIds } = settleElection(state.votes, state.voteRound);
  if (runoffIds) {
    return enterPhase(
      {
        ...state,
        lastVote: result,
        votes: {},
        voteRound: 2,
        voteCandidateIds: runoffIds,
        log: appendLog(state.log, state.round, "vote_runoff", namesOf(state.players, runoffIds)),
      },
      "vote",
      env
    );
  }
  const outId = result.eliminatedUserId;
  if (!outId) {
    return startClueRound(
      { ...state, lastVote: result, log: appendLog(state.log, state.round, "vote_none") },
      state.round + 1,
      env
    );
  }
  const players = state.players.map((p) => (p.userId === outId ? { ...p, alive: false } : p));
  const eliminated = players.find((p) => p.userId === outId)!;
  const next: UndercoverState = {
    ...state,
    players,
    lastVote: result,
    lastEliminated: { userId: outId, role: eliminated.role },
    log: appendLog(state.log, state.round, "vote_out", [eliminated.name]),
  };
  const spies = players.filter((p) => p.alive && p.role === "undercover").length;
  const civilians = players.filter((p) => p.alive && p.role === "civilian").length;
  const winner: UndercoverRole | null =
    spies === 0
      ? "civilian"
      : civilians === 0 || (civilians === 1 && spies === 1)
        ? "undercover"
        : null;
  if (winner) {
    return enterPhase(
      { ...next, winner, log: appendLog(next.log, next.round, `winner_${winner}`) },
      "game_over",
      env
    );
  }
  return startClueRound(next, state.round + 1, env);
}

export function currentSpeakerId(state: UndercoverState): string | null {
  return state.phase === "clue" ? (state.turnOrder[state.turnIndex] ?? null) : null;
}

export function applyUndercoverAction(
  state: UndercoverState,
  actorId: string,
  action: GameAction,
  env: EngineEnv
): EngineResult<UndercoverState> {
  const actor = state.players.find((p) => p.userId === actorId);
  if (!actor || !actor.alive) {
    return reject("notPlayer");
  }

  switch (action.type) {
    case "peek_done": {
      if (state.phase !== "peek") return reject("wrongPhase");
      if (actor.seen) return reject("alreadyDone");
      const players = state.players.map((p) =>
        p.userId === actorId ? { ...p, seen: true } : p
      );
      const next = { ...state, players };
      const everyone = players.every((p) => !p.alive || p.seen);
      return accept(everyone ? startClueRound(next, next.round, env) : next);
    }
    case "clue": {
      if (state.phase !== "clue") return reject("wrongPhase");
      if (currentSpeakerId(state) !== actorId) return reject("notYourTurn");
      const minimum = Math.min(state.minSpeechMs, state.speechMs);
      if (env.now < (state.turnStartedAt ?? 0) + minimum) return reject("tooEarly");
      // An empty text means the clue was only spoken out loud.
      const text = action.text.trim().slice(0, MAX_CLUE_LENGTH);
      const players = state.players.map((p) =>
        p.userId === actorId ? { ...p, clues: [...p.clues, { round: state.round, text }] } : p
      );
      return accept(nextSpeaker({ ...state, players }, env));
    }
    case "vote": {
      if (state.phase !== "vote") return reject("wrongPhase");
      const target = state.players.find((p) => p.userId === action.targetUserId && p.alive);
      if (
        !target ||
        target.userId === actorId ||
        (state.voteCandidateIds && !state.voteCandidateIds.includes(target.userId))
      ) {
        return reject("invalidTarget");
      }
      const votes = { ...state.votes, [actorId]: target.userId };
      const next = { ...state, votes };
      const everyone = state.players.every((p) => !p.alive || votes[p.userId]);
      return accept(everyone ? resolveVote(next, env) : next);
    }
    default:
      return reject("invalidAction");
  }
}

export function advanceUndercover(state: UndercoverState, env: EngineEnv): UndercoverState {
  switch (state.phase) {
    case "peek":
      return startClueRound(state, state.round, env);
    case "clue":
      return nextSpeaker(state, env);
    case "vote":
      return resolveVote(state, env);
    default:
      return state;
  }
}
