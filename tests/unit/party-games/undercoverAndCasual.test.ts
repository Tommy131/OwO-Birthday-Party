import { describe, expect, it } from "vitest";
import type { GameAction, GameKind, GameSeat } from "@domain/gameViews";
import type { EngineEnv } from "../../../server/features/party-games/domain/common.js";
import {
  applyEngineAction,
  openLobby,
  playerLimits,
  startSession,
  takeSeat,
  advanceEngine,
  type GameSession,
} from "../../../server/features/party-games/domain/session.js";
import {
  advanceUndercover,
  applyUndercoverAction,
  createUndercover,
  undercoverCountFor,
  type UndercoverState,
} from "../../../server/features/party-games/domain/undercover.js";
import { projectGame } from "../../../server/features/party-games/domain/views.js";
import type { WerewolfState } from "../../../server/features/party-games/domain/werewolf.js";
import { loadGameContent } from "../../../server/features/party-games/infrastructure/gameContentLoader.js";

const content = loadGameContent();
const env: EngineEnv = { rng: () => 0.42, now: 1_000_000 };

function seats(count: number): GameSeat[] {
  return Array.from({ length: count }, (_, i) => ({
    userId: `u${i + 1}`,
    name: `P${i + 1}`,
    seat: i + 1,
  }));
}

function lobby(kind: GameKind, players: number): GameSession {
  return seats(players).reduce((session, seat) => {
    const result = takeSeat(session, seat, playerLimits(kind, content));
    return result.ok ? result.session : session;
  }, openLobby("g1", kind));
}

function started(kind: GameKind, players: number): GameSession {
  const result = startSession(lobby(kind, players), content, env);
  if (!result.ok) throw new Error(result.reason);
  return result.session;
}

function act(state: UndercoverState, actor: string, action: GameAction): UndercoverState {
  // Speakers have had their minimum time by the time they act.
  const result = applyUndercoverAction(
    state,
    actor,
    action,
    { ...env, now: (state.turnStartedAt ?? env.now) + 10_000 }
  );
  if (!result.ok) throw new Error(`${actor} ${action.type}: ${result.reason}`);
  return result.state;
}

const newMatch = (players: number) => createUndercover(seats(players), content.wordPairs[0]!, env);
const peekAll = (state: UndercoverState) =>
  state.players.reduce((s, p) => act(s, p.userId, { type: "peek_done" }), state);
const finishClues = (state: UndercoverState) => {
  let s = state;
  while (s.phase === "clue") {
    s = act(s, s.turnOrder[s.turnIndex]!, { type: "clue", text: "hint" });
  }
  return s;
};

describe("Lobby", () => {
  it.each([
    ["werewolf", 6, 15],
    ["undercover", 4, 15],
    ["missions", 1, 50],
    ["trivia", 1, 50],
  ] as const)("%s needs %i to %i players", (kind, min, max) => {
    expect(playerLimits(kind, content)).toEqual({ min, max });
    expect(startSession(lobby(kind, min - 1), content, env)).toEqual({
      ok: false,
      reason: "notEnoughPlayers",
    });
    expect(startSession(lobby(kind, min), content, env).ok).toBe(true);
    expect(lobby(kind, max + 2).seats).toHaveLength(max);
  });

  it("closes the seats once the match runs", () => {
    const session = started("undercover", 4);
    expect(
      takeSeat(session, { userId: "late", name: "Late" }, playerLimits("undercover", content))
    ).toEqual({ ok: false, reason: "notInLobby" });
  });

  it("lets late arrivals pick up missions while the board runs", () => {
    const session = started("missions", 1);
    const joined = takeSeat(
      session,
      { userId: "late", name: "Late" },
      playerLimits("missions", content)
    );
    if (!joined.ok) throw new Error(joined.reason);
    const word = content.missions.find((m) => m.kind === "text_word")!;
    const sent = applyEngineAction(
      joined.session.engine!,
      "late",
      { type: "mission_text", missionId: word.id, text: "cheers" },
      env
    );
    expect(sent.ok).toBe(true);
  });

  it("keeps the seats of the last match for the next lobby", () => {
    const next = openLobby("g2", "undercover", [
      { userId: "u3", name: "P3" },
      { userId: "u1", name: "P1" },
    ]);
    expect(next.seats.map((s) => [s.userId, s.seat])).toEqual([
      ["u3", 1],
      ["u1", 2],
    ]);
  });
});

describe("Undercover rules", () => {
  it("scales the number of undercover players", () => {
    expect([4, 6, 7, 10, 11, 15].map(undercoverCountFor)).toEqual([1, 1, 2, 2, 3, 3]);
  });

  it("passes the turn on when the clue timer runs out", () => {
    const s = peekAll(newMatch(4));
    expect(s.autoAdvanceAt).toBe(s.timerEndsAt);
    expect(s.autoAdvanceAt).toBeGreaterThan(env.now);
    const next = advanceUndercover(s, env);
    expect(next.turnIndex).toBe(1);
    expect(finishClues(next).autoAdvanceAt).toBeNull();
  });

  it("keeps a speaker from ending their turn before ten seconds", () => {
    const s = peekAll(newMatch(4));
    const speaker = s.turnOrder[0]!;
    expect(applyUndercoverAction(s, speaker, { type: "clue", text: "x" }, env)).toEqual({
      ok: false,
      reason: "tooEarly",
    });
    expect(act(s, speaker, { type: "clue", text: "x" }).turnIndex).toBe(1);
  });

  it("uses the speaking time the host set", () => {
    const s = createUndercover(seats(4), content.wordPairs[0]!, env, 30);
    expect(s.speechMs).toBe(30_000);
  });

  it("enforces the speaking order", () => {
    const s = peekAll(newMatch(5));
    expect(s.phase).toBe("clue");
    const other = s.turnOrder[1]!;
    expect(applyUndercoverAction(s, other, { type: "clue", text: "x" }, env)).toEqual({
      ok: false,
      reason: "notYourTurn",
    });
  });

  it("never eliminates anybody without votes", () => {
    let s = finishClues(peekAll(newMatch(5)));
    expect(s.phase).toBe("vote");
    s = advanceUndercover(s, env);
    expect(s.players.every((p) => p.alive)).toBe(true);
    expect(s.phase).toBe("clue");
    expect(s.round).toBe(2);
  });

  it("waits for every ballot, then reveals the eliminated side and decides the winner", () => {
    let s = finishClues(peekAll(newMatch(5)));
    const spy = s.players.find((p) => p.role === "undercover")!.userId;
    const civilians = s.players.filter((p) => p.userId !== spy).map((p) => p.userId);
    for (const voter of civilians) {
      s = act(s, voter, { type: "vote", targetUserId: spy });
      expect(s.phase).toBe("vote");
    }
    s = act(s, spy, { type: "vote", targetUserId: civilians[0]! });
    expect(s.lastEliminated).toEqual({ userId: spy, role: "undercover" });
    expect(s.winner).toBe("civilian");
    const overSession: GameSession = { ...openLobby("g-over", "undercover"), stage: "finished", engine: s };
    const overPlay = projectGame(overSession, content, { userId: null, godView: false }).play!;
    if (overPlay.kind !== "undercover") throw new Error("wrong game");
    expect(overPlay.pairReveal).toMatchObject({
      civilian: s.wordPair.civilian,
      undercover: s.wordPair.undercover,
      why: s.wordPair.why,
      origin: s.wordPair.origin,
    });
  });

  it("lets the undercover side win only when 1 civilian and 1 spy remain or all civilians are out", () => {
    let s = finishClues(peekAll(newMatch(4)));
    const spy = s.players.find((p) => p.role === "undercover")!.userId;
    const civilians = s.players.filter((p) => p.userId !== spy).map((p) => p.userId);
    // 1st elimination: 3 civilians vs 1 spy -> 2 civilians vs 1 spy (continues)
    const firstVictim = civilians[0]!;
    for (const p of s.players) {
      s = act(s, p.userId, { type: "vote", targetUserId: p.userId === firstVictim ? spy : firstVictim });
    }
    expect(s.winner).toBeNull();
    expect(s.phase).toBe("clue");

    // 2nd elimination: 2 civilians vs 1 spy -> 1 civilian vs 1 spy (undercover wins)
    s = finishClues(s);
    const secondVictim = civilians[1]!;
    for (const p of s.players.filter((pl) => pl.alive)) {
      s = act(s, p.userId, { type: "vote", targetUserId: p.userId === secondVictim ? spy : secondVictim });
    }
    expect(s.winner).toBe("undercover");
    expect(s.phase).toBe("game_over");
  });

  it("continues a 7-player match at 1 civilian vs 2 spies until all civilians are out", () => {
    let s = peekAll(newMatch(7));
    const spies = s.players.filter((p) => p.role === "undercover").map((p) => p.userId);
    const civilians = s.players.filter((p) => p.role === "civilian").map((p) => p.userId);
    expect(spies).toHaveLength(2);
    expect(civilians).toHaveLength(5);

    const voteOut = (state: UndercoverState, victim: string) => {
      let cur = finishClues(state);
      const alive = cur.players.filter((p) => p.alive);
      const fallback = alive.find((p) => p.userId !== victim)!.userId;
      for (const p of alive) {
        cur = act(cur, p.userId, { type: "vote", targetUserId: p.userId === victim ? fallback : victim });
      }
      return cur;
    };

    // Eliminate 4 civilians -> 1 civilian and 2 spies remain -> game must continue!
    for (const victim of civilians.slice(0, 4)) {
      s = voteOut(s, victim);
      expect(s.winner).toBeNull();
      expect(s.phase).toBe("clue");
    }

    // Eliminate last civilian -> 0 civilians left -> undercover wins!
    s = voteOut(s, civilians[4]!);
    expect(s.winner).toBe("undercover");
    expect(s.phase).toBe("game_over");
  });

  it("revotes once after a tie, then moves on", () => {
    let s = finishClues(peekAll(newMatch(4)));
    const ballots = { u1: "u2", u2: "u1", u3: "u1", u4: "u2" };
    for (const [voter, target] of Object.entries(ballots)) {
      s = act(s, voter, { type: "vote", targetUserId: target });
    }
    expect(s.voteRound).toBe(2);
    expect(s.voteCandidateIds?.sort()).toEqual(["u1", "u2"]);
    for (const [voter, target] of Object.entries(ballots)) {
      s = act(s, voter, { type: "vote", targetUserId: target });
    }
    expect(s.phase).toBe("clue");
    expect(s.players.every((p) => p.alive)).toBe(true);
  });
});

describe("Per-viewer privacy", () => {
  it("never tells an undercover player their side or shows another word", () => {
    const session = started("undercover", 5);
    const engine = session.engine as UndercoverState;
    for (const player of engine.players) {
      const view = projectGame(session, content, { userId: player.userId, godView: false });
      const play = view.play!;
      if (play.kind !== "undercover") throw new Error("wrong game");
      expect(play.players.every((p) => p.role === null && p.word === null)).toBe(true);
      const otherWord =
        player.role === "undercover" ? engine.wordPair.civilian : engine.wordPair.undercover;
      expect(JSON.stringify(view)).not.toContain(otherWord.en);
      expect(JSON.stringify(view)).not.toContain('"undercover":{');
    }
  });

  it("shows the audience no words and no werewolf secrets", () => {
    const undercover = started("undercover", 5);
    const words = (undercover.engine as UndercoverState).wordPair;
    const audience = JSON.stringify(
      projectGame(undercover, content, { userId: null, godView: false })
    );
    expect(audience).not.toContain(words.civilian.en);
    expect(audience).not.toContain(words.undercover.en);
    expect(
      (projectGame(undercover, content, { userId: null, godView: true }).play as {
        pairReveal: unknown;
      }).pairReveal
    ).toBeNull();

    const wolfGame = projectGame(started("werewolf", 11), content, {
      userId: null,
      godView: false,
    }).play!;
    if (wolfGame.kind !== "werewolf") throw new Error("wrong game");
    expect(wolfGame.players.every((p) => p.role === null)).toBe(true);
    expect(wolfGame).toMatchObject({ wolves: null, myNotes: null, witch: null, prompt: null });
    expect(JSON.stringify(wolfGame)).not.toMatch(/lastTargetId|savedTonight|wolfTargetId/);
  });

  it("shows werewolves their pack and nobody else", () => {
    const session = started("werewolf", 8);
    const players = (session.engine as { players: Array<{ userId: string; role: string }> }).players;
    for (const player of players) {
      const play = projectGame(session, content, { userId: player.userId, godView: false }).play!;
      if (play.kind !== "werewolf") throw new Error("wrong game");
      const visible = play.players.filter((p) => p.role !== null).map((p) => p.userId);
      const expected =
        player.role === "werewolf"
          ? players.filter((p) => p.role === "werewolf").map((p) => p.userId)
          : [player.userId];
      expect(visible).toEqual(expected);
    }
  });

  it("gives every player a notes list holding nothing of anybody else", () => {
    const session = started("werewolf", 8);
    const engine = session.engine as WerewolfState;
    for (const player of engine.players) {
      const play = projectGame(session, content, { userId: player.userId, godView: false }).play!;
      if (play.kind !== "werewolf") throw new Error("wrong game");
      const own = engine.notes.filter((n) => n.userId === player.userId);
      expect(play.myNotes?.map((n) => n.id)).toEqual(own.map((n) => n.id));
      expect(play.myNotes?.some((n) => "userId" in n || "ownerName" in n)).toBe(false);
    }
  });

  it("keeps the trivia answer secret until the reveal", () => {
    let session = started("trivia", 2);
    const before = projectGame(session, content, { userId: "u1", godView: false });
    expect(JSON.stringify(before)).not.toContain("correctIndex");
    const answered = applyEngineAction(
      session.engine!,
      "u1",
      { type: "trivia_answer", optionIndex: 0 },
      env
    );
    if (!answered.ok) throw new Error(answered.reason);
    expect(
      applyEngineAction(answered.state, "u1", { type: "trivia_answer", optionIndex: 1 }, env)
    ).toEqual({ ok: false, reason: "alreadyDone" });
    session = { ...session, engine: advanceEngine(answered.state, env) };
    const after = projectGame(session, content, { userId: "u1", godView: false }).play!;
    if (after.kind !== "trivia") throw new Error("wrong game");
    expect(after.reveal?.correctIndex).toBe(content.trivia[0]!.correctIndex);
    expect(after.reveal?.optionCounts[0]).toBe(1);
  });

  it("ranks mission points", () => {
    const session = started("missions", 2);
    const word = content.missions.find((m) => m.kind === "text_word")!;
    let engine = session.engine!;
    for (const [userId, text] of [["u1", "happy"], ["u2", "birthday"]] as const) {
      const sent = applyEngineAction(engine, userId, { type: "mission_text", missionId: word.id, text }, env);
      if (!sent.ok) throw new Error(sent.reason);
      engine = sent.state;
    }
    const play = projectGame({ ...session, engine }, content, {
      userId: "u1",
      godView: false,
    }).play!;
    if (play.kind !== "missions") throw new Error("wrong game");
    expect(play.leaderboard.map((e) => e.score)).toEqual([word.points, word.points]);
    expect(play.completedIds).toEqual([word.id]);
  });
});
