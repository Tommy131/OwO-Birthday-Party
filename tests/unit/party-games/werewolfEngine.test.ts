import { describe, expect, it } from "vitest";
import type { GameAction, GameSeat, WerewolfRole } from "@domain/gameViews";
import type { EngineEnv } from "../../../server/features/party-games/domain/common.js";
import { loadGameContent } from "../../../server/features/party-games/infrastructure/gameContentLoader.js";
import {
  advanceWerewolf,
  applyWerewolfAction,
  buildRolePool,
  createWerewolf,
  findPreset,
  type WerewolfState,
} from "../../../server/features/party-games/domain/werewolf.js";

const { werewolfPresets } = loadGameContent();
const env: EngineEnv = { rng: () => 0.42, now: 1_000_000 };

function seats(count: number): GameSeat[] {
  return Array.from({ length: count }, (_, i) => ({
    userId: `u${i + 1}`,
    name: `P${i + 1}`,
    seat: i + 1,
  }));
}

/** A 11-player game with fixed roles, so every rule can be driven precisely. */
const ROLES: WerewolfRole[] = [
  "werewolf", "werewolf", "werewolf", "werewolf",
  "guard", "seer", "witch", "hunter",
  "villager", "villager", "villager",
];
const [W1, W2, W3, W4, GUARD, SEER, WITCH, HUNTER, V1, V2, V3] = ROLES.map(
  (_, i) => `u${i + 1}`
) as [string, string, string, string, string, string, string, string, string, string, string];

function fixedGame(): WerewolfState {
  const state = createWerewolf(seats(11), findPreset(werewolfPresets, 11)!, env);
  const players = state.players.map((p, i) => ({ ...p, role: ROLES[i]! }));
  // Past the role confirmation, at the start of the first night.
  return advanceWerewolf({ ...state, players, notes: [] }, env);
}

function act(state: WerewolfState, actor: string, action: GameAction): WerewolfState {
  const result = applyWerewolfAction(state, actor, action, env);
  if (!result.ok) throw new Error(`${actor} ${action.type}: ${result.reason}`);
  return result.state;
}

function refused(state: WerewolfState, actor: string, action: GameAction): string {
  const result = applyWerewolfAction(state, actor, action, env);
  return result.ok ? "accepted" : result.reason;
}

function wolvesKill(state: WerewolfState, target: string): WerewolfState {
  return state.players
    .filter((p) => p.alive && p.role === "werewolf")
    .reduce((s, w) => act(s, w.userId, { type: "wolf_vote", targetUserId: target }), state);
}

function night(
  state: WerewolfState,
  plan: { guard?: string | null; wolf: string; save?: boolean; poison?: string }
): WerewolfState {
  let s = act(state, GUARD, { type: "guard_protect", targetUserId: plan.guard ?? null });
  s = wolvesKill(s, plan.wolf);
  s = act(s, SEER, { type: "seer_check", targetUserId: W1 });
  return act(s, WITCH, {
    type: "witch_act",
    save: plan.save ?? false,
    poisonTargetUserId: plan.poison ?? null,
  });
}

/** Lets every remaining speaker run out of time, which ends the day's discussion. */
function toVote(state: WerewolfState, at: EngineEnv = env): WerewolfState {
  let s = state;
  while (s.phase === "day_discuss") s = advanceWerewolf(s, at);
  return s;
}

const alive = (state: WerewolfState, id: string) =>
  state.players.find((p) => p.userId === id)!.alive;

function everyoneVotes(state: WerewolfState, pick: (voter: string) => string | null) {
  return state.players
    .filter((p) => p.alive)
    .reduce(
      (s, p) =>
        s.phase === "day_vote" && s.voteRound === state.voteRound
          ? act(s, p.userId, { type: "day_vote", targetUserId: pick(p.userId) })
          : s,
      state
    );
}

describe("Werewolf rules", () => {
  it("deals the preset specials for every supported size and fills the rest with villagers", () => {
    for (let size = 6; size <= 15; size += 1) {
      const preset = findPreset(werewolfPresets, size)!;
      const pool = buildRolePool(preset, size);
      expect(pool).toHaveLength(size);
      expect(pool.filter((r) => r === "werewolf")).toHaveLength(preset.roles.werewolf!);
    }
    expect(findPreset(werewolfPresets, 5)).toBeNull();
    expect(findPreset(werewolfPresets, 16)).toBeNull();
  });

  it("skips roles the preset does not use", () => {
    const state = createWerewolf(seats(6), findPreset(werewolfPresets, 6)!, env);
    expect(advanceWerewolf(state, env).phase).toBe("night_wolf");
  });

  it("starts the first night only after everyone confirmed their role", () => {
    let s = createWerewolf(seats(6), findPreset(werewolfPresets, 6)!, env);
    expect(s.phase).toBe("role_reveal");
    expect(s.autoAdvanceAt).toBeNull();
    for (const p of s.players.slice(0, 5)) {
      s = act(s, p.userId, { type: "ready" });
      expect(s.phase).toBe("role_reveal");
    }
    expect(refused(s, "u1", { type: "ready" })).toBe("alreadyDone");
    s = act(s, "u6", { type: "ready" });
    expect(s.phase).toBe("night_wolf");
    expect(s.round).toBe(1);
    expect(s.readyIds).toEqual([]);
  });

  it("introduces the wolves to each other in their private notes", () => {
    const s = createWerewolf(seats(8), findPreset(werewolfPresets, 8)!, env);
    const wolves = s.players.filter((p) => p.role === "werewolf");
    expect(s.notes.map((n) => n.userId).sort()).toEqual(wolves.map((p) => p.userId).sort());
    for (const note of s.notes) {
      expect(note.key).toBe("wolf_pack");
      expect(note.names).toHaveLength(wolves.length - 1);
    }
  });

  it("writes each night result into its owner's notes only", () => {
    const s = night(fixedGame(), { guard: V2, wolf: V1, save: true });
    const keys = (id: string) => s.notes.filter((n) => n.userId === id).map((n) => n.key);
    expect(keys(GUARD)).toEqual(["guard_protected"]);
    expect(keys(W1)).toEqual(["wolf_attacked"]);
    expect(keys(SEER)).toEqual(["seer_wolf"]);
    expect(keys(WITCH)).toEqual(["witch_saved"]);
    expect(keys(V3)).toEqual([]);
    expect(s.notes.find((n) => n.userId === WITCH)!.names).toEqual(["P9"]);
  });

  it("passes the turn on by itself when a speaker's time is up", () => {
    const s = night(fixedGame(), { wolf: V1 });
    expect(s.phase).toBe("day_discuss");
    expect(s.autoAdvanceAt).toBe(s.timerEndsAt);
    const next = advanceWerewolf(s, env);
    expect(next.phase).toBe("day_discuss");
    expect(next.speakIndex).toBe(1);
    expect(toVote(next).phase).toBe("day_vote");
  });

  it("only lets the right living player act in the right phase", () => {
    const state = fixedGame();
    expect(state.phase).toBe("night_guard");
    expect(refused(state, V1, { type: "guard_protect", targetUserId: V1 })).toBe("wrongPhase");
    expect(refused(state, W1, { type: "wolf_vote", targetUserId: V1 })).toBe("wrongPhase");
    expect(refused(state, "stranger", { type: "ready" })).toBe("notPlayer");
    const wolfTurn = act(state, GUARD, { type: "guard_protect", targetUserId: null });
    expect(refused(wolfTurn, W1, { type: "wolf_vote", targetUserId: W2 })).toBe("invalidTarget");
  });

  it("waits for every wolf before resolving their vote", () => {
    let s = act(fixedGame(), GUARD, { type: "guard_protect", targetUserId: null });
    for (const wolf of [W1, W2, W3]) {
      s = act(s, wolf, { type: "wolf_vote", targetUserId: V1 });
      expect(s.phase).toBe("night_wolf");
    }
    // All four have chosen, but not the same player: the pack has to agree first.
    s = act(s, W4, { type: "wolf_vote", targetUserId: V2 });
    expect(s.phase).toBe("night_wolf");
    expect(s.wolfTargetId).toBeNull();
    expect(Object.keys(s.wolfVotes)).toHaveLength(4);
    // A wolf changes their mind and the attack goes ahead.
    s = act(s, W4, { type: "wolf_vote", targetUserId: V1 });
    expect(s.phase).toBe("night_seer");
    expect(s.wolfTargetId).toBe(V1);
  });

  it("attacks nobody when the host skips a night in which the pack never agreed", () => {
    let s = act(fixedGame(), GUARD, { type: "guard_protect", targetUserId: null });
    s = act(s, W1, { type: "wolf_vote", targetUserId: V1 });
    s = act(s, W2, { type: "wolf_vote", targetUserId: V2 });
    s = advanceWerewolf(s, env);
    expect(s.phase).toBe("night_seer");
    expect(s.wolfTargetId).toBeNull();
    expect(s.notes.filter((n) => n.key === "wolf_no_target")).toHaveLength(4);
  });

  it("tells the seer the truth", () => {
    let s = act(fixedGame(), GUARD, { type: "guard_protect", targetUserId: null });
    s = wolvesKill(s, V1);
    s = act(s, SEER, { type: "seer_check", targetUserId: W2 });
    expect(s.seerChecks).toEqual([{ round: 1, targetUserId: W2, isWolf: true }]);
  });

  it.each([
    ["nobody protects", {}, false],
    ["guard protects", { guard: V1 }, true],
    ["witch saves", { save: true }, true],
    ["guard and witch together cancel out", { guard: V1, save: true }, false],
  ])("resolves the wolf attack when %s", (_label, plan, survives) => {
    const s = night(fixedGame(), { wolf: V1, ...plan });
    expect(alive(s, V1)).toBe(survives);
    expect(s.phase).toBe("day_discuss");
  });

  it("forbids guarding the same player twice and using a potion twice", () => {
    let s = night(fixedGame(), { guard: V1, wolf: V2, save: true });
    s = advanceWerewolf(toVote(s), env);
    expect(s.phase).toBe("night_guard");
    expect(refused(s, GUARD, { type: "guard_protect", targetUserId: V1 })).toBe("invalidTarget");
    s = act(s, GUARD, { type: "guard_protect", targetUserId: V2 });
    s = wolvesKill(s, V3);
    s = act(s, SEER, { type: "seer_check", targetUserId: W2 });
    expect(refused(s, WITCH, { type: "witch_act", save: true, poisonTargetUserId: null })).toBe(
      "potionUnavailable"
    );
  });

  it("lets the witch save herself only on the first night", () => {
    let s = act(fixedGame(), GUARD, { type: "guard_protect", targetUserId: null });
    s = wolvesKill(s, WITCH);
    s = act(s, SEER, { type: "seer_check", targetUserId: W2 });
    expect(refused(s, WITCH, { type: "witch_act", save: true, poisonTargetUserId: null })).toBe(
      "accepted"
    );
    expect(
      refused({ ...s, round: 2 }, WITCH, {
        type: "witch_act",
        save: true,
        poisonTargetUserId: null,
      })
    ).toBe("potionUnavailable");
  });

  it("gives a hunter killed by wolves one shot", () => {
    let s = night(fixedGame(), { wolf: HUNTER });
    expect(s.phase).toBe("hunter_shot");
    expect(refused(s, V1, { type: "hunter_shoot", targetUserId: W1 })).toBe("wrongPhase");
    s = act(s, HUNTER, { type: "hunter_shoot", targetUserId: W1 });
    expect(alive(s, W1)).toBe(false);
    expect(s.phase).toBe("day_discuss");
  });

  it("gives a poisoned hunter no shot", () => {
    const s = night(fixedGame(), { wolf: V1, poison: HUNTER });
    expect(alive(s, HUNTER)).toBe(false);
    expect(s.phase).toBe("day_discuss");
  });

  it("lets the living speak one after another in a random order", () => {
    let s = night(fixedGame(), { wolf: V1 });
    const living = s.players.filter((p) => p.alive).map((p) => p.userId);
    expect([...s.speakOrder].sort()).toEqual([...living].sort());
    const order = [...s.speakOrder];
    for (const [index, speaker] of order.entries()) {
      // Only the one whose turn it is may speak, and only after the minimum time.
      const stranger = order[(index + 1) % order.length]!;
      expect(refused(s, stranger, { type: "end_speech" })).toBe("wrongPhase");
      expect(refused(s, speaker, { type: "end_speech" })).toBe("tooEarly");
      const tenSecondsIn = { ...env, now: s.turnStartedAt! + 10_000 };
      const result = applyWerewolfAction(s, speaker, { type: "end_speech" }, tenSecondsIn);
      if (!result.ok) throw new Error(result.reason);
      s = result.state;
      expect(s.phase).toBe(index === order.length - 1 ? "day_vote" : "day_discuss");
      if (s.phase === "day_discuss") expect(s.speakOrder[s.speakIndex]).toBe(order[index + 1]);
    }
  });

  it("gives every speaker the time the host set and moves on when it runs out", () => {
    const state = createWerewolf(seats(6), findPreset(werewolfPresets, 6)!, env, 25);
    expect(state.speechMs).toBe(25_000);
    const first = night(fixedGame(), { wolf: V1 });
    expect(first.timerEndsAt).toBe(env.now + 60_000);
    expect(first.turnStartedAt).toBe(env.now);
  });

  it("revotes once after a tie and eliminates nobody after a second tie", () => {
    let s = toVote(night(fixedGame(), { wolf: V1 }));
    // Ten living players split five against five.
    const camp = [W1, W2, W3, W4, GUARD];
    s = everyoneVotes(s, (v) => (camp.includes(v) ? V2 : W1 === v ? V2 : W1));
    expect(s.phase).toBe("day_vote");
    expect(s.voteRound).toBe(2);
    expect(s.voteCandidateIds?.sort()).toEqual([V2, W1].sort());
    expect(refused(s, SEER, { type: "day_vote", targetUserId: V3 })).toBe("invalidTarget");
    s = everyoneVotes(s, (v) => (camp.includes(v) ? V2 : W1));
    expect(s.phase).toBe("night_guard");
    expect(s.round).toBe(2);
    expect(s.players.filter((p) => !p.alive).map((p) => p.userId)).toEqual([V1]);
  });

  it("lets the village win by voting out every wolf", () => {
    let s = fixedGame();
    const wolves = [W1, W2, W3, W4];
    for (const wolf of wolves) {
      // Close the night without casualties, then vote the next wolf out.
      while (s.phase !== "day_discuss") s = advanceWerewolf(s, env);
      s = toVote(s);
      s = everyoneVotes(s, (v) => (v === wolf ? null : wolf));
    }
    expect(s.phase).toBe("game_over");
    expect(s.winner).toBe("good");
  });

  it("lets the wolves win once they equal the village", () => {
    let s = fixedGame();
    for (const target of [V1, V2, V3]) {
      while (s.phase !== "night_wolf") s = advanceWerewolf(s, env);
      s = wolvesKill(s, target);
      while (s.phase !== "day_discuss" && s.phase !== "game_over") s = advanceWerewolf(s, env);
      if (s.phase !== "game_over") s = advanceWerewolf(toVote(s), env);
    }
    expect(s.winner).toBe("werewolf");
  });

  it("delays a night phase whose role is gone instead of skipping it", () => {
    let s = night(fixedGame(), { wolf: SEER });
    s = advanceWerewolf(toVote(s), env);
    s = act(s, GUARD, { type: "guard_protect", targetUserId: null });
    s = wolvesKill(s, V1);
    expect(s.phase).toBe("night_seer");
    expect(s.autoAdvanceAt).toBeGreaterThan(env.now + 7_000);
  });
});
