import { describe, expect, it } from "vitest";
import type { RoomMember, UndercoverWordPair } from "@domain/types";
import { createArenaSession, endArenaGame, startArenaGame } from "@modules/party-games/domain/arenaSession";
import { createUndercoverGame, stepUndercoverGame } from "@modules/party-games/domain/undercoverEngine";
import { createWerewolfGame, stepWerewolfGame } from "@modules/party-games/domain/werewolfEngine";

function makeMembers(count: number): RoomMember[] {
  const locales = ["en", "zh-CN", "de", "id"] as const;
  return Array.from({ length: count }, (_, idx) => ({
    userId: `u-${idx + 1}`,
    username: `player${idx + 1}`,
    displayName: `Player ${idx + 1}`,
    role: idx === 0 ? "host" : "guest",
    preferredLocale: locales[idx % locales.length] ?? "en",
    joinedAt: "2026-11-30T19:00:00.000Z",
  }));
}

const SAMPLE_WORD_PAIR: UndercoverWordPair = {
  id: "wp-1",
  category: "Drinks",
  civilian: {
    en: "Bubble Tea",
    "zh-CN": "珍珠奶茶",
    de: "Bubble Tea",
    id: "Boba",
  },
  undercover: {
    en: "Iced Latte",
    "zh-CN": "冰拿铁",
    de: "Eislatte",
    id: "Es Latte",
  },
};

describe("Party Games Arena Session & Engines", () => {
  it("enforces single active game per arena until the current match ends", () => {
    const initial = createArenaSession();
    expect(initial.activeGame).toBeNull();

    const started = startArenaGame(initial, "werewolf", "2026-11-30T20:00:00.000Z");
    expect(started.ok).toBe(true);
    if (!started.ok) {
      throw new Error("Expected werewolf game to start");
    }

    const blocked = startArenaGame(started.state, "undercover");
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.reason).toBe("GAME_ALREADY_ACTIVE");
      expect(blocked.activeGame).toBe("werewolf");
    }

    const unlocked = endArenaGame();
    expect(unlocked.activeGame).toBeNull();

    const switched = startArenaGame(unlocked, "undercover");
    expect(switched.ok).toBe(true);
  });

  it("autonomously advances 10-player Werewolf from night to game_over with referee logs", () => {
    const members = makeMembers(10);
    let state = createWerewolfGame(members, "u-1", 42);
    expect(state.players).toHaveLength(10);
    expect(state.phase).toBe("night_guard");

    let guard = 0;
    while (state.phase !== "game_over" && guard < 120) {
      const aliveTargets = state.players.filter((p) => p.alive && p.userId !== "u-1");
      state = stepWerewolfGame(state, aliveTargets[0]?.userId);
      guard += 1;
    }

    expect(state.phase).toBe("game_over");
    expect(["good", "werewolf"]).toContain(state.winner);
    expect(state.logs.length).toBeGreaterThan(4);
    expect(state.globalAnalysis["zh-CN"].length).toBeGreaterThan(0);
    expect(state.globalAnalysis.de.length).toBeGreaterThan(0);
  });

  it("autonomously advances 8-player Undercover from peek to game_over", () => {
    const members = makeMembers(8);
    let state = createUndercoverGame(members, "u-1", SAMPLE_WORD_PAIR, [2, 6]);
    expect(state.players).toHaveLength(8);
    expect(state.phase).toBe("peek");

    let guard = 0;
    while (state.phase !== "game_over" && guard < 60) {
      const target = state.players.find((p) => p.alive && p.userId !== "u-1");
      state = stepUndercoverGame(
        state,
        target
          ? { humanClue: "Sweet cup with ice", humanVoteTargetId: target.userId }
          : { humanClue: "Sweet cup with ice" }
      );
      guard += 1;
    }

    expect(state.phase).toBe("game_over");
    expect(["civilian", "undercover"]).toContain(state.winner);
    expect(state.players.some((p) => p.clues.length > 0)).toBe(true);
  });
});
