/**
 * Deterministic Werewolf rules.
 *
 * Everyone first confirms having read their role.
 * Night: guard → werewolves → seer → witch (only roles present in the preset). A wolf victim dies
 * when guard and antidote agree (both or neither); guard plus antidote cancel each other out.
 * The witch uses at most one potion per night and may save herself only on the first night.
 * A hunter may shoot when killed by wolves or by vote, never when poisoned. Day votes allow one
 * revote between tied players; a second tie eliminates nobody.
 */
import type {
  GameAction,
  GameLogEntry,
  GameSeat,
  VoteResult,
  WerewolfNote,
  WerewolfPhase,
  WerewolfRole,
} from "../../../../src/domain/gameViews.js";
import { DEFAULT_SPEECH_SECONDS, MIN_SPEECH_SECONDS } from "../../../../src/domain/gameViews.js";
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

export type NightRole = "guard" | "werewolf" | "seer" | "witch";

export interface WerewolfPreset {
  id: string;
  minPlayers: number;
  maxPlayers: number;
  roles: Partial<Record<WerewolfRole, number>>;
  nightOrder: NightRole[];
}

export type DeathCause = "wolf" | "poison" | "guard_conflict" | "vote" | "hunter";

export interface WerewolfPlayer extends GameSeat {
  role: WerewolfRole;
  alive: boolean;
  deathCause: DeathCause | null;
}

export interface WerewolfState {
  kind: "werewolf";
  step: number;
  round: number;
  phase: WerewolfPhase;
  players: WerewolfPlayer[];
  nightOrder: NightRole[];
  guard: { targetId: string | null; lastTargetId: string | null };
  wolfVotes: Record<string, string>;
  wolfTargetId: string | null;
  seerChecks: Array<{ round: number; targetUserId: string; isWolf: boolean }>;
  notes: Array<WerewolfNote & { userId: string }>;
  witch: { saveUsed: boolean; poisonUsed: boolean; savedTonight: boolean; poisonTargetId: string | null };
  readyIds: string[];
  /** Speaking time of one player, set by the host before the game. */
  speechMs: number;
  minSpeechMs: number;
  /** Today's random speaking order, and whose turn it is. */
  speakOrder: string[];
  speakIndex: number;
  turnStartedAt: number | null;
  dayVotes: Record<string, string | null>;
  voteRound: number;
  voteCandidateIds: string[] | null;
  lastVote: VoteResult | null;
  pendingHunter: { userId: string; resume: "day" | "night" } | null;
  winner: "good" | "werewolf" | null;
  speeches?: Array<{ round: number; userId: string; name: string; text: string }>;
  log: GameLogEntry[];
  /** The discussion limit, or a random delay for a night role that cannot act (hides who is gone). */
  autoAdvanceAt: number | null;
  timerEndsAt: number | null;
}

const IDLE_PHASE_MIN_MS = 8_000;
const IDLE_PHASE_SPREAD_MS = 7_000;

const NIGHT_PHASES: Record<NightRole, WerewolfPhase> = {
  guard: "night_guard",
  werewolf: "night_wolf",
  seer: "night_seer",
  witch: "night_witch",
};

export function isNightPhase(phase: WerewolfPhase): boolean {
  return phase.startsWith("night_");
}

export function findPreset(
  presets: readonly WerewolfPreset[],
  playerCount: number
): WerewolfPreset | null {
  return (
    presets.find((p) => playerCount >= p.minPlayers && playerCount <= p.maxPlayers) ?? null
  );
}

/** Special roles come from the preset; villagers fill every remaining seat. */
export function buildRolePool(preset: WerewolfPreset, playerCount: number): WerewolfRole[] {
  const pool: WerewolfRole[] = [];
  for (const [role, count] of Object.entries(preset.roles) as Array<[WerewolfRole, number]>) {
    if (role === "villager") {
      continue;
    }
    for (let i = 0; i < count; i += 1) {
      pool.push(role);
    }
  }
  while (pool.length < playerCount) {
    pool.push("villager");
  }
  return pool.slice(0, playerCount);
}

export function createWerewolf(
  seats: readonly GameSeat[],
  preset: WerewolfPreset,
  env: EngineEnv,
  speechSeconds: number = DEFAULT_SPEECH_SECONDS
): WerewolfState {
  const roles = shuffle(buildRolePool(preset, seats.length), env.rng);
  const base: WerewolfState = {
    kind: "werewolf",
    step: 0,
    round: 1,
    phase: "night_wolf",
    players: seats.map((seat, idx) => ({
      ...seat,
      role: roles[idx]!,
      alive: true,
      deathCause: null,
    })),
    nightOrder: preset.nightOrder,
    guard: { targetId: null, lastTargetId: null },
    wolfVotes: {},
    wolfTargetId: null,
    seerChecks: [],
    notes: [],
    witch: { saveUsed: false, poisonUsed: false, savedTonight: false, poisonTargetId: null },
    readyIds: [],
    speechMs: speechSeconds * 1000,
    minSpeechMs: env.minSpeechMs ?? MIN_SPEECH_SECONDS * 1000,
    speakOrder: [],
    speakIndex: 0,
    turnStartedAt: null,
    dayVotes: {},
    voteRound: 1,
    voteCandidateIds: null,
    lastVote: null,
    pendingHunter: null,
    winner: null,
    speeches: [],
    log: [],
    autoAdvanceAt: null,
    timerEndsAt: null,
  };
  const wolves = base.players.filter((p) => p.role === "werewolf");
  const briefed = wolves.reduce((state, wolf) => {
    const mates = wolves.filter((p) => p.userId !== wolf.userId).map((p) => p.name);
    return addNote(state, [wolf.userId], mates.length ? "wolf_pack" : "wolf_alone", mates);
  }, base);
  return enterPhase(briefed, "role_reveal", env);
}

function addNote(
  state: WerewolfState,
  userIds: readonly string[],
  key: string,
  names: string[] = []
): WerewolfState {
  const notes = [...state.notes];
  for (const userId of userIds) {
    notes.push({ id: `note-${notes.length + 1}`, userId, round: state.round, key, names });
  }
  return { ...state, notes };
}

/** Living players who can still do something in the given phase. */
export function actorsFor(state: WerewolfState): WerewolfPlayer[] {
  const alive = state.players.filter((p) => p.alive);
  switch (state.phase) {
    case "role_reveal":
      return alive;
    case "night_guard":
      return alive.filter((p) => p.role === "guard");
    case "night_wolf":
      return alive.filter((p) => p.role === "werewolf");
    case "night_seer":
      return alive.filter((p) => p.role === "seer");
    case "night_witch":
      return state.witch.saveUsed && state.witch.poisonUsed
        ? []
        : alive.filter((p) => p.role === "witch");
    case "hunter_shot":
      return state.players.filter((p) => p.userId === state.pendingHunter?.userId);
    case "day_discuss":
      // One speaker at a time, in the order drawn at dawn.
      return alive.filter((p) => p.userId === state.speakOrder[state.speakIndex]);
    case "day_vote":
      return alive;
    default:
      return [];
  }
}

/** Starts the turn of whoever is next in today's order (or opens the vote when all have spoken). */
function startTurn(state: WerewolfState, index: number, env: EngineEnv): WerewolfState {
  if (index >= state.speakOrder.length) {
    return enterPhase({ ...state, speakIndex: index, turnStartedAt: null }, "day_vote", env);
  }
  const deadline = env.now + state.speechMs;
  return {
    ...state,
    phase: "day_discuss",
    step: state.step + 1,
    speakIndex: index,
    turnStartedAt: env.now,
    timerEndsAt: deadline,
    autoAdvanceAt: deadline,
  };
}

function enterPhase(state: WerewolfState, phase: WerewolfPhase, env: EngineEnv): WerewolfState {
  if (phase === "day_discuss") {
    const order = shuffle(
      state.players.filter((p) => p.alive).map((p) => p.userId),
      env.rng
    );
    return startTurn({ ...state, speakOrder: order, readyIds: [] }, 0, env);
  }
  const next: WerewolfState = {
    ...state,
    phase,
    step: state.step + 1,
    autoAdvanceAt: null,
    timerEndsAt: null,
    turnStartedAt: null,
  };
  if (isNightPhase(phase) && actorsFor(next).length === 0) {
    next.autoAdvanceAt =
      env.now + IDLE_PHASE_MIN_MS + Math.floor(env.rng() * IDLE_PHASE_SPREAD_MS);
  }
  return next;
}

function startNight(state: WerewolfState, round: number, env: EngineEnv): WerewolfState {
  const fresh: WerewolfState = {
    ...state,
    round,
    guard: { targetId: null, lastTargetId: state.guard.lastTargetId },
    wolfVotes: {},
    wolfTargetId: null,
    witch: { ...state.witch, savedTonight: false, poisonTargetId: null },
    readyIds: [],
    dayVotes: {},
    voteRound: 1,
    voteCandidateIds: null,
  };
  return enterPhase(fresh, NIGHT_PHASES[fresh.nightOrder[0]!], env);
}

function nextNightPhase(state: WerewolfState, env: EngineEnv): WerewolfState {
  const index = state.nightOrder.findIndex((role) => NIGHT_PHASES[role] === state.phase);
  const nextRole = state.nightOrder[index + 1];
  return nextRole ? enterPhase(state, NIGHT_PHASES[nextRole], env) : resolveNight(state, env);
}

function checkWinner(players: readonly WerewolfPlayer[]): "good" | "werewolf" | null {
  const wolves = players.filter((p) => p.alive && p.role === "werewolf").length;
  const good = players.filter((p) => p.alive && p.role !== "werewolf").length;
  if (wolves === 0) {
    return "good";
  }
  return wolves >= good ? "werewolf" : null;
}

function kill(
  players: readonly WerewolfPlayer[],
  deaths: ReadonlyMap<string, DeathCause>
): WerewolfPlayer[] {
  return players.map((p) => {
    const cause = deaths.get(p.userId);
    return cause && p.alive ? { ...p, alive: false, deathCause: cause } : p;
  });
}

function afterDeaths(state: WerewolfState, resume: "day" | "night", env: EngineEnv): WerewolfState {
  const cleared: WerewolfState = { ...state, pendingHunter: null };
  const winner = checkWinner(cleared.players);
  if (winner) {
    return enterPhase(
      { ...cleared, winner, log: appendLog(cleared.log, cleared.round, `winner_${winner}`) },
      "game_over",
      env
    );
  }
  return resume === "day"
    ? enterPhase(cleared, "day_discuss", env)
    : startNight(cleared, cleared.round + 1, env);
}

function resolveNight(state: WerewolfState, env: EngineEnv): WerewolfState {
  const deaths = new Map<string, DeathCause>();
  const victim = state.wolfTargetId;
  if (victim) {
    const guarded = victim === state.guard.targetId;
    const saved = state.witch.savedTonight;
    if (guarded === saved) {
      deaths.set(victim, guarded ? "guard_conflict" : "wolf");
    }
  }
  if (state.witch.poisonTargetId) {
    deaths.set(state.witch.poisonTargetId, "poison");
  }

  const players = kill(state.players, deaths);
  const dead = namesOf(players, [...deaths.keys()]);
  const next: WerewolfState = {
    ...state,
    players,
    // The vote of the previous day is stale once a new night has been resolved.
    lastVote: null,
    log: appendLog(state.log, state.round, dead.length ? "night_deaths" : "night_peaceful", dead),
  };
  const hunter = players.find(
    (p) => p.role === "hunter" && deaths.has(p.userId) && p.deathCause !== "poison"
  );
  if (hunter) {
    return enterPhase(
      { ...next, pendingHunter: { userId: hunter.userId, resume: "day" } },
      "hunter_shot",
      env
    );
  }
  return afterDeaths(next, "day", env);
}

/** The one target every vote names, or `null` when the votes differ or there are none. */
export function unanimousTarget(votes: Record<string, string>): string | null {
  const targets = new Set(Object.values(votes));
  return targets.size === 1 ? [...targets][0]! : null;
}

function resolveWolfVote(state: WerewolfState, env: EngineEnv): WerewolfState {
  // The pack only attacks when it agrees; a split pack (or a skipped night) attacks nobody.
  const wolfTargetId = unanimousTarget(state.wolfVotes);
  const noted = addNote(
    { ...state, wolfTargetId },
    actorsFor(state).map((p) => p.userId),
    wolfTargetId ? "wolf_attacked" : "wolf_no_target",
    wolfTargetId ? namesOf(state.players, [wolfTargetId]) : []
  );
  return nextNightPhase(noted, env);
}

function resolveDayVote(state: WerewolfState, env: EngineEnv): WerewolfState {
  const { result, runoffIds } = settleElection(state.dayVotes, state.voteRound);
  if (runoffIds) {
    return enterPhase(
      {
        ...state,
        lastVote: result,
        dayVotes: {},
        voteRound: 2,
        voteCandidateIds: runoffIds,
        log: appendLog(state.log, state.round, "vote_runoff", namesOf(state.players, runoffIds)),
      },
      "day_vote",
      env
    );
  }
  const outId = result.eliminatedUserId;
  if (!outId) {
    return afterDeaths(
      { ...state, lastVote: result, log: appendLog(state.log, state.round, "vote_none") },
      "night",
      env
    );
  }
  const players = kill(state.players, new Map([[outId, "vote"]]));
  const next: WerewolfState = {
    ...state,
    players,
    lastVote: result,
    log: appendLog(state.log, state.round, "vote_out", namesOf(players, [outId])),
  };
  if (players.some((p) => p.userId === outId && p.role === "hunter")) {
    return enterPhase(
      { ...next, pendingHunter: { userId: outId, resume: "night" } },
      "hunter_shot",
      env
    );
  }
  return afterDeaths(next, "night", env);
}

function resolveHunterShot(
  state: WerewolfState,
  targetId: string | null,
  env: EngineEnv
): WerewolfState {
  const resume = state.pendingHunter?.resume ?? "day";
  if (!targetId) {
    return afterDeaths(
      { ...state, log: appendLog(state.log, state.round, "hunter_pass") },
      resume,
      env
    );
  }
  const players = kill(state.players, new Map([[targetId, "hunter"]]));
  return afterDeaths(
    {
      ...state,
      players,
      log: appendLog(state.log, state.round, "hunter_shot", namesOf(players, [targetId])),
    },
    resume,
    env
  );
}

export function canWitchSave(state: WerewolfState, witchId: string): boolean {
  return (
    !state.witch.saveUsed &&
    state.wolfTargetId !== null &&
    (state.wolfTargetId !== witchId || state.round === 1)
  );
}

export function applyWerewolfAction(
  state: WerewolfState,
  actorId: string,
  action: GameAction,
  env: EngineEnv
): EngineResult<WerewolfState> {
  const actor = state.players.find((p) => p.userId === actorId);
  if (!actor) {
    return reject("notPlayer");
  }
  const isActor = actorsFor(state).some((p) => p.userId === actorId);
  const aliveTarget = (id: string) => state.players.find((p) => p.userId === id && p.alive);
  const allowed = (phase: WerewolfPhase) => state.phase === phase && isActor;

  switch (action.type) {
    case "guard_protect": {
      if (!allowed("night_guard")) return reject("wrongPhase");
      const target = action.targetUserId;
      if (target && (!aliveTarget(target) || target === state.guard.lastTargetId)) {
        return reject("invalidTarget");
      }
      const noted = addNote(
        { ...state, guard: { targetId: target, lastTargetId: target } },
        [actorId],
        target ? "guard_protected" : "guard_skipped",
        target ? namesOf(state.players, [target]) : []
      );
      return accept(nextNightPhase(noted, env));
    }
    case "wolf_vote": {
      if (!allowed("night_wolf")) return reject("wrongPhase");
      const target = aliveTarget(action.targetUserId);
      if (!target || target.role === "werewolf") return reject("invalidTarget");
      const voted: WerewolfState = {
        ...state,
        wolfVotes: { ...state.wolfVotes, [actorId]: target.userId },
      };
      const allVoted = actorsFor(voted).every((p) => voted.wolfVotes[p.userId]);
      // Everybody has chosen, but the attack waits until they chose the same player.
      return accept(
        allVoted && unanimousTarget(voted.wolfVotes) ? resolveWolfVote(voted, env) : voted
      );
    }
    case "seer_check": {
      if (!allowed("night_seer")) return reject("wrongPhase");
      const target = aliveTarget(action.targetUserId);
      if (!target || target.userId === actorId) return reject("invalidTarget");
      const check = {
        round: state.round,
        targetUserId: target.userId,
        isWolf: target.role === "werewolf",
      };
      const noted = addNote(
        { ...state, seerChecks: [...state.seerChecks, check] },
        [actorId],
        check.isWolf ? "seer_wolf" : "seer_good",
        [target.name]
      );
      return accept(nextNightPhase(noted, env));
    }
    case "witch_act": {
      if (!allowed("night_witch")) return reject("wrongPhase");
      const poison = action.poisonTargetUserId;
      if (action.save && poison) return reject("potionUnavailable");
      if (action.save && !canWitchSave(state, actorId)) return reject("potionUnavailable");
      if (poison) {
        if (state.witch.poisonUsed) return reject("potionUnavailable");
        if (!aliveTarget(poison) || poison === actorId) return reject("invalidTarget");
      }
      const used: WerewolfState = {
        ...state,
        witch: {
          saveUsed: state.witch.saveUsed || action.save,
          poisonUsed: state.witch.poisonUsed || Boolean(poison),
          savedTonight: action.save,
          poisonTargetId: poison,
        },
      };
      const potionTarget = action.save ? state.wolfTargetId : poison;
      const noted = addNote(
        used,
        [actorId],
        action.save ? "witch_saved" : poison ? "witch_poisoned" : "witch_passed",
        potionTarget ? namesOf(state.players, [potionTarget]) : []
      );
      return accept(nextNightPhase(noted, env));
    }
    case "hunter_shoot": {
      if (!allowed("hunter_shot")) return reject("wrongPhase");
      if (action.targetUserId && !aliveTarget(action.targetUserId)) return reject("invalidTarget");
      return accept(resolveHunterShot(state, action.targetUserId, env));
    }
    case "ready": {
      if (!allowed("role_reveal")) return reject("wrongPhase");
      if (state.readyIds.includes(actorId)) return reject("alreadyDone");
      const readyIds = [...state.readyIds, actorId];
      const next = { ...state, readyIds };
      if (!actorsFor(next).every((p) => readyIds.includes(p.userId))) return accept(next);
      return accept(startNight(next, next.round, env));
    }
    case "end_speech": {
      if (!allowed("day_discuss")) return reject("wrongPhase");
      // A turn cannot be over before it had a fair length.
      const minimum = Math.min(state.minSpeechMs, state.speechMs);
      if (env.now < (state.turnStartedAt ?? 0) + minimum) return reject("tooEarly");
      const text = action.text?.trim().slice(0, 300);
      const speeches = text
        ? [...(state.speeches ?? []), { round: state.round, userId: actor.userId, name: actor.name, text }]
        : state.speeches;
      const next = speeches ? { ...state, speeches } : state;
      return accept(startTurn(next, state.speakIndex + 1, env));
    }
    case "day_vote": {
      if (!allowed("day_vote")) return reject("wrongPhase");
      const target = action.targetUserId;
      if (
        target &&
        (!aliveTarget(target) ||
          target === actorId ||
          (state.voteCandidateIds && !state.voteCandidateIds.includes(target)))
      ) {
        return reject("invalidTarget");
      }
      const voted: WerewolfState = {
        ...state,
        dayVotes: { ...state.dayVotes, [actorId]: target },
      };
      const everyone = actorsFor(voted).every((p) => p.userId in voted.dayVotes);
      return accept(everyone ? resolveDayVote(voted, env) : voted);
    }
    default:
      return reject("invalidAction");
  }
}

/** Skip whoever has not acted yet and move on (host override or idle-phase timeout). */
export function advanceWerewolf(state: WerewolfState, env: EngineEnv): WerewolfState {
  switch (state.phase) {
    case "role_reveal":
      return startNight(state, state.round, env);
    case "night_guard":
      return nextNightPhase({ ...state, guard: { targetId: null, lastTargetId: null } }, env);
    case "night_wolf":
      return resolveWolfVote(state, env);
    case "night_seer":
    case "night_witch":
      return nextNightPhase(state, env);
    case "hunter_shot":
      return resolveHunterShot(state, null, env);
    case "day_discuss":
      return startTurn(state, state.speakIndex + 1, env);
    case "day_vote":
      return resolveDayVote(state, env);
    default:
      return state;
  }
}
