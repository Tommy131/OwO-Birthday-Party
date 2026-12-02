/** Shared pure helpers for the game engines. No IO; randomness and time are injected. */
import type {
  GameLogEntry,
  GameSeat,
  VoteResult,
  VoteTallyEntry,
} from "../../../../src/domain/gameViews.js";

export interface EngineEnv {
  /** Uniform in [0, 1). */
  rng: () => number;
  /** Epoch milliseconds. */
  now: number;
  /** Shortest speaking turn in ms; tests lower it, normally ten seconds. */
  minSpeechMs?: number | undefined;
  /** The acting player runs the party, whether or not they have a seat. */
  actorIsHost?: boolean | undefined;
}

export type ActionError =
  | "notPlayer"
  | "wrongPhase"
  | "invalidTarget"
  | "alreadyDone"
  | "notYourTurn"
  | "potionUnavailable"
  | "tooEarly"
  | "invalidAction"
  | "invalidText"
  | "duplicateText";

export type EngineResult<S> = { ok: true; state: S } | { ok: false; reason: ActionError };

export function accept<S>(state: S): EngineResult<S> {
  return { ok: true, state };
}

export function reject<S>(reason: ActionError): EngineResult<S> {
  return { ok: false, reason };
}

export function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

export function pickRandom<T>(items: readonly T[], rng: () => number): T | undefined {
  return items[Math.floor(rng() * items.length)];
}

/** Tally secret ballots; a `null` ballot is an abstention. */
export function tallyVotes(
  votes: Record<string, string | null>
): { tally: VoteTallyEntry[]; leaders: string[] } {
  const byTarget = new Map<string | null, string[]>();
  for (const [voterId, targetId] of Object.entries(votes)) {
    const voters = byTarget.get(targetId);
    if (voters) {
      voters.push(voterId);
    } else {
      byTarget.set(targetId, [voterId]);
    }
  }
  const tally = [...byTarget.entries()]
    .map(([targetUserId, voterIds]) => ({ targetUserId, voterIds }))
    .sort((a, b) => b.voterIds.length - a.voterIds.length);

  let top = 0;
  let leaders: string[] = [];
  for (const entry of tally) {
    if (entry.targetUserId === null) {
      continue;
    }
    if (entry.voterIds.length > top) {
      top = entry.voterIds.length;
      leaders = [entry.targetUserId];
    } else if (entry.voterIds.length === top) {
      leaders.push(entry.targetUserId);
    }
  }
  return { tally, leaders };
}

export interface ElectionOutcome {
  result: VoteResult;
  /** Candidates of the single revote that follows a first-round tie. */
  runoffIds: string[] | null;
}

export function settleElection(
  votes: Record<string, string | null>,
  voteRound: number
): ElectionOutcome {
  const { tally, leaders } = tallyVotes(votes);
  const tie = leaders.length > 1;
  const eliminatedUserId = leaders.length === 1 ? leaders[0]! : null;
  return {
    result: { tally, eliminatedUserId, tie },
    runoffIds: tie && voteRound === 1 ? leaders : null,
  };
}

export function appendLog(
  log: readonly GameLogEntry[],
  round: number,
  key: string,
  names: string[] = []
): GameLogEntry[] {
  return [...log, { id: `log-${log.length + 1}`, round, key, names }];
}

export function namesOf(seats: readonly GameSeat[], userIds: readonly string[]): string[] {
  return seats.filter((s) => userIds.includes(s.userId)).map((s) => s.name);
}
