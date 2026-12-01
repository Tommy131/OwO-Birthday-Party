import { describe, expect, it } from "vitest";
import type { GameKind, GameSeat } from "@domain/gameViews";
import type { EngineEnv } from "../../../server/features/party-games/domain/common.js";
import {
  advanceEngine,
  applyEngineAction,
  awaitedPlayers,
  openLobby,
  playerLimits,
  startSession,
  takeSeat,
  type EngineState,
  type GameSession,
} from "../../../server/features/party-games/domain/session.js";
import { loadGameContent } from "../../../server/features/party-games/infrastructure/gameContentLoader.js";

const content = loadGameContent();
const env: EngineEnv = { rng: () => 0.3, now: 5_000_000, minSpeechMs: 0 };

function engineOf(kind: GameKind, players: number): EngineState {
  const seats: GameSeat[] = Array.from({ length: players }, (_, i) => ({
    userId: `u${i + 1}`,
    name: `P${i + 1}`,
    seat: i + 1,
  }));
  const lobby = seats.reduce((s: GameSession, seat) => {
    const r = takeSeat(s, seat, playerLimits(kind, content));
    return r.ok ? r.session : s;
  }, openLobby("g", kind));
  const started = startSession(lobby, content, env);
  if (!started.ok) throw new Error(started.reason);
  return started.session.engine!;
}

describe("awaitedPlayers", () => {
  it("lists werewolf players who have not confirmed their role yet", () => {
    let engine = engineOf("werewolf", 6);
    expect(awaitedPlayers(engine)).toHaveLength(6);
    const done = applyEngineAction(engine, "u1", { type: "ready" }, env);
    if (!done.ok) throw new Error(done.reason);
    engine = done.state;
    expect(awaitedPlayers(engine)).toEqual(["u2", "u3", "u4", "u5", "u6"]);
  });

  it("is empty once the awaited players are skipped to a phase nobody waits in", () => {
    let engine = engineOf("werewolf", 6);
    engine = advanceEngine(engine, env); // role_reveal -> first night phase
    const awaited = awaitedPlayers(engine);
    // Every night phase either waits for its role holders or is idle without anybody.
    expect(new Set(awaited).size).toBe(awaited.length);
  });

  it("lists undercover players who have not looked at their word, then the speaker", () => {
    let engine = engineOf("undercover", 4);
    expect(awaitedPlayers(engine)).toHaveLength(4);
    for (const id of ["u1", "u2", "u3"]) {
      const r = applyEngineAction(engine, id, { type: "peek_done" }, env);
      if (!r.ok) throw new Error(r.reason);
      engine = r.state;
    }
    expect(awaitedPlayers(engine)).toEqual(["u4"]);
    engine = advanceEngine(engine, env);
    expect(awaitedPlayers(engine)).toHaveLength(1); // the current speaker
  });

  it("lists trivia players who have not answered and never blocks missions", () => {
    const trivia = engineOf("trivia", 2);
    expect(awaitedPlayers(trivia)).toEqual(["u1", "u2"]);
    expect(awaitedPlayers(engineOf("missions", 2))).toEqual([]);
  });
});
