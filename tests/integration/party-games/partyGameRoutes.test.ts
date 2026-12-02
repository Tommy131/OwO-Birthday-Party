import { afterEach, beforeEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import type { GameEnvelope, WerewolfView } from "../../../src/domain/gameViews.js";
import { createTestParty, type TestParty, type TestUser } from "../support/testApp.js";

interface Frame {
  channel: "public" | "private";
  type: string;
  payload: Record<string, unknown>;
}

describe("Party games: lobby, permissions, private actions", () => {
  let party: TestParty;
  let code: string;
  let clockSkew = 0;

  beforeEach(async () => {
    clockSkew = 0;
    party = await createTestParty({
      guests: 6,
      deps: {
        // Speakers must wait ten seconds before ending a turn; the test moves the clock instead.
        gameEnv: () => ({ rng: Math.random, now: Date.now() + clockSkew }),
      },
    });
    code = await party.openRoom();
  });

  afterEach(async () => {
    await party.close();
  });

  const url = (suffix = "") => `/api/rooms/${code}/game${suffix}`;
  const view = async (user: TestUser, query = "") =>
    (await party.call(user, "GET", url(query))).json().data as GameEnvelope;
  const openLobby = (user: TestUser, kind: string) =>
    party.call(user, "POST", url("/lobby"), { kind });
  const sit = (user: TestUser) => party.call(user, "POST", url("/seat"));

  it("lets only the host open, start, advance and end a match by default", async () => {
    const [guest] = party.guests;
    const refusedOpen = await openLobby(guest!, "undercover");
    expect(refusedOpen.statusCode).toBe(403);
    expect(refusedOpen.json().error.messageKey).toBe("games.error.controlForbidden");

    expect((await openLobby(party.host, "undercover")).statusCode).toBe(201);
    for (const g of party.guests.slice(0, 4)) {
      expect((await sit(g)).statusCode).toBe(200);
    }
    for (const suffix of ["/start", "/end"]) {
      expect((await party.call(guest!, "POST", url(suffix))).statusCode).toBe(403);
    }
    expect((await party.call(guest!, "POST", url("/advance"), { seq: 1 })).statusCode).toBe(403);
    expect(
      (await party.call(guest!, "DELETE", url(`/seats/${party.guests[1]!.userId}`))).statusCode
    ).toBe(403);
    expect((await view(guest!)).canControl).toBe(false);
    expect((await party.call(party.host, "POST", url("/start"))).statusCode).toBe(200);
  });

  it("hands control to members when the host changes the policy", async () => {
    const res = await party.call(party.host, "PATCH", "/api/setup/settings", {
      firstUserOnlyAdmin: true,
      roomCreationPolicy: "admin_only",
      gameControlPolicy: "all_members",
    });
    expect(res.statusCode).toBe(200);
    expect((await openLobby(party.guests[0]!, "missions")).statusCode).toBe(201);
  });

  it("waits in a lobby until enough players joined", async () => {
    await openLobby(party.host, "undercover");
    for (const g of party.guests.slice(0, 3)) await sit(g);
    const lobby = await view(party.guests[0]!);
    expect(lobby.game).toMatchObject({ stage: "lobby", play: null, limits: { min: 4 } });
    expect(lobby.game!.seats).toHaveLength(3);

    const early = await party.call(party.host, "POST", url("/start"));
    expect(early.statusCode).toBe(409);
    expect(early.json().error.messageKey).toBe("games.error.notEnoughPlayers");

    // Cannot open a second waiting lobby while undercover is still in lobby.
    const secondWhileOpen = await openLobby(party.host, "trivia");
    expect(secondWhileOpen.statusCode).toBe(409);
    expect(secondWhileOpen.json().error.messageKey).toBe("games.error.lobbyAlreadyOpen");

    await sit(party.guests[3]!);
    const startRes = await party.call(party.host, "POST", url("/start"));
    expect(startRes.json().data.game.stage).toBe("playing");
    // Late arrivals watch.
    expect((await sit(party.guests[4]!)).statusCode).toBe(409);
    expect((await view(party.guests[4]!)).game!.seated).toBe(false);
    // Once undercover has started, the host may open another waiting lobby.
    expect((await openLobby(party.host, "trivia")).statusCode).toBe(201);
  });

  it("allows at most one open waiting lobby per user across all games", async () => {
    // Host opens a Werewolf lobby -> cannot open a second lobby (Draw & Guess / Missions / Werewolf).
    const first = await openLobby(party.host, "werewolf");
    expect(first.statusCode).toBe(201);
    const firstId = first.json().data.game.gameId as string;

    for (const kind of ["werewolf", "draw_guess", "missions"]) {
      const dup = await openLobby(party.host, kind);
      expect(dup.statusCode).toBe(409);
      expect(dup.json().error.messageKey).toBe("games.error.lobbyAlreadyOpen");
    }

    // Closing the waiting lobby frees the slot immediately.
    expect((await party.call(party.host, "POST", url(`/end?gameId=${firstId}`))).statusCode).toBe(200);
    const reopened = await openLobby(party.host, "draw_guess");
    expect(reopened.statusCode).toBe(201);

    // Under all_members policy, another user can hold their own single lobby independently.
    await party.call(party.host, "PATCH", "/api/setup/settings", {
      firstUserOnlyAdmin: true,
      roomCreationPolicy: "admin_only",
      gameControlPolicy: "all_members",
    });
    const guestFirst = await openLobby(party.guests[0]!, "draw_chain");
    expect(guestFirst.statusCode).toBe(201);
    const guestSecond = await openLobby(party.guests[0]!, "co_draw");
    expect(guestSecond.statusCode).toBe(409);
    expect(guestSecond.json().error.messageKey).toBe("games.error.lobbyAlreadyOpen");
  });

  it("refuses stale, foreign and out-of-room actions", async () => {
    await openLobby(party.host, "undercover");
    for (const g of party.guests.slice(0, 4)) await sit(g);
    await party.call(party.host, "POST", url("/start"));
    const player = party.guests[0]!;
    const seq = (await view(player)).game!.seq;
    const action = { type: "peek_done" };

    const stale = await party.call(player, "POST", url("/actions"), { seq: seq + 5, action });
    expect(stale.json().error.messageKey).toBe("games.error.staleAction");
    const spectator = await party.call(party.guests[5]!, "POST", url("/actions"), { seq, action });
    expect(spectator.statusCode).toBe(403);
    const outsider = party.addUser("Outsider");
    expect((await party.call(outsider, "GET", url())).statusCode).toBe(403);
    expect((await party.call(player, "POST", url("/actions"), { seq, action })).statusCode).toBe(
      200
    );
  });

  it("offers the referee view only to a host who is not playing", async () => {
    await openLobby(party.host, "werewolf");
    for (const g of party.guests) await sit(g);
    await party.call(party.host, "POST", url("/start"));

    const referee = await view(party.host, "?godView=1");
    expect(referee.canUseGodView).toBe(true);
    expect((referee.game!.play as WerewolfView).players.every((p) => p.role)).toBe(true);

    const screen = await view(party.host, "?godView=1&audience=1");
    expect((screen.game!.play as WerewolfView).players.every((p) => p.role === null)).toBe(true);

    const guest = await view(party.guests[0]!, "?godView=1");
    expect(guest.canUseGodView).toBe(false);
    expect(guest.game!.godView).toBe(false);

    await party.call(party.host, "POST", url("/end"));
    await openLobby(party.host, "werewolf");
    await sit(party.host);
    for (const g of party.guests) await sit(g);
    await party.call(party.host, "POST", url("/start"));
    const playingHost = await view(party.host, "?godView=1");
    expect(playingHost.canUseGodView).toBe(false);
    expect(
      (playingHost.game!.play as WerewolfView).players.filter((p) => p.role).length
    ).toBeLessThan(7);
  });

  it("tells every other member at once when a lobby is opened", async () => {
    const address = await party.built.fastify.listen({ port: 0, host: "127.0.0.1" });
    const guest = party.guests[0]!;
    const frames: Frame[] = [];
    const ws = new WebSocket(`${address.replace("http", "ws")}/ws?room=${code}`, {
      headers: { cookie: guest.cookie },
    });
    ws.on("message", (raw) => frames.push(JSON.parse(String(raw)) as Frame));
    await new Promise((resolve, reject) => {
      ws.once("open", resolve);
      ws.once("error", reject);
    });
    await new Promise((r) => setTimeout(r, 60));
    frames.length = 0;

    await openLobby(party.host, "undercover");
    await new Promise((r) => setTimeout(r, 80));

    const update = frames.find((f) => f.type === "game.state.updated");
    expect(update?.channel).toBe("public");
    expect((await view(guest)).games.map((g) => g.stage)).toEqual(["lobby"]);
    ws.close();
  });

  it("keeps night actions off the public channel and wakes only the actors", async () => {
    await openLobby(party.host, "werewolf");
    for (const g of party.guests) await sit(g);
    const address = await party.built.fastify.listen({ port: 0, host: "127.0.0.1" });
    const frames = new Map<string, Frame[]>();
    const sockets: WebSocket[] = [];
    for (const user of party.guests) {
      const ws = new WebSocket(`${address.replace("http", "ws")}/ws?room=${code}`, {
        headers: { cookie: user.cookie },
      });
      frames.set(user.userId, []);
      ws.on("message", (raw) => frames.get(user.userId)!.push(JSON.parse(String(raw)) as Frame));
      await new Promise((resolve, reject) => {
        ws.once("open", resolve);
        ws.once("error", reject);
      });
      sockets.push(ws);
    }

    await party.call(party.host, "POST", url("/start"));
    const reveal = (await view(party.host)).game!;
    await party.call(party.host, "POST", url("/advance"), { seq: reveal.seq });
    const roles = new Map<string, string>();
    for (const g of party.guests) {
      roles.set(g.userId, (await view(g)).game!.play!.kind === "werewolf"
        ? ((await view(g)).game!.play as WerewolfView).myRole!
        : "");
    }
    const wolves = party.guests.filter((g) => roles.get(g.userId) === "werewolf");
    const others = party.guests.filter((g) => roles.get(g.userId) !== "werewolf");
    await new Promise((r) => setTimeout(r, 60));
    for (const f of frames.values()) f.length = 0;

    const wolfView = (await view(wolves[0]!)).game!;
    await party.call(wolves[0]!, "POST", url("/actions"), {
      seq: wolfView.seq,
      action: { type: "wolf_vote", targetUserId: others[0]!.userId },
    });
    await new Promise((r) => setTimeout(r, 80));

    for (const other of others) {
      expect(frames.get(other.userId)).toEqual([]);
    }
    expect(frames.get(wolves[1]!.userId)!.map((f) => [f.channel, f.type])).toEqual([
      ["private", "game.private.sync"],
    ]);
    const teammate = (await view(wolves[1]!)).game!.play as WerewolfView;
    expect(teammate.wolves!.votes[wolves[0]!.userId]).toBe(others[0]!.userId);

    await party.call(wolves[1]!, "POST", url("/actions"), {
      seq: wolfView.seq,
      action: { type: "wolf_vote", targetUserId: others[0]!.userId },
    });
    await new Promise((r) => setTimeout(r, 80));
    const seer = party.guests.find((g) => roles.get(g.userId) === "seer")!;
    for (const g of party.guests) {
      const woken = frames.get(g.userId)!.some((f) => f.type === "game.private.wake");
      expect(woken).toBe(g === seer);
      const publicFrames = frames.get(g.userId)!.filter((f) => f.channel === "public");
      expect(JSON.stringify(publicFrames)).not.toMatch(/role|werewolf"?,"seat|wordPair/);
    }
    sockets.forEach((ws) => ws.close());
  });

  it("plays undercover to the end and shares one battle report", async () => {
    await openLobby(party.host, "undercover");
    const players = party.guests.slice(0, 4);
    for (const g of players) await sit(g);
    await party.call(party.host, "POST", url("/start"));

    for (let guard = 0; guard < 80; guard += 1) {
      clockSkew += 11_000;
      const current = (await view(party.host)).game!;
      if (current.stage === "finished") break;
      let acted = false;
      for (const p of players) {
        const mine = (await view(p)).game!;
        const play = mine.play!;
        if (play.kind !== "undercover" || !play.prompt || play.prompt.submitted) continue;
        const action =
          play.prompt.action === "peek_done"
            ? { type: "peek_done" }
            : play.prompt.action === "clue"
              ? { type: "clue", text: "sweet" }
              : { type: "vote", targetUserId: play.prompt.targetUserIds[0] };
        const res = await party.call(p, "POST", url("/actions"), { seq: mine.seq, action });
        expect(res.statusCode).toBe(200);
        acted = true;
        break;
      }
      expect(acted).toBe(true);
    }

    const done = (await view(players[0]!)).game!;
    expect(done.stage).toBe("finished");
    const report = await party.call(players[0]!, "POST", url("/report"), { locale: "de" });
    expect(report.statusCode).toBe(200);
    const shared = (await view(players[1]!)).game!.reports;
    expect(shared.de).toContain("Runde");
    expect(shared.en).toBeTruthy();
    expect((await openLobby(party.host, "missions")).statusCode).toBe(201);
  });

  it("frees a lobby seat when its owner is removed from the room", async () => {
    await openLobby(party.host, "missions");
    const guest = party.guests[0]!;
    await party.call(guest, "POST", url("/seat?slot=side"));
    expect((await view(party.host)).side!.seats).toHaveLength(1);
    await party.call(party.host, "DELETE", `/api/rooms/${code}/members/${guest.userId}`);
    expect((await view(party.host)).side!.seats).toEqual([]);
  });

  it("runs the mission board beside a board game", async () => {
    const [first, late] = party.guests;
    await openLobby(party.host, "missions");
    await party.call(first!, "POST", url("/seat?slot=side"));
    await party.call(party.host, "POST", url("/start?slot=side"));
    expect((await openLobby(party.host, "undercover")).statusCode).toBe(201);
    for (const g of party.guests.slice(0, 4)) await sit(g);
    await party.call(party.host, "POST", url("/start"));

    // Somebody arriving later may still take missions, but not a seat in the board game.
    expect((await party.call(late!, "POST", url("/seat?slot=side"))).statusCode).toBe(200);
    const both = await view(late!);
    expect(both.game!.kind).toBe("undercover");
    expect(both.side!.kind).toBe("missions");
    const side = both.side!;
    if (side.play?.kind !== "missions") throw new Error("wrong game");
    const claim = await party.call(late!, "POST", url("/actions"), {
      seq: side.seq,
      action: {
        type: "mission_text",
        missionId: side.play.missions.find((m) => m.kind === "text_word")!.id,
        text: "cheers",
      },
    });
    expect(claim.statusCode).toBe(200);

    await party.call(party.host, "POST", url("/end"));
    const after = await view(late!);
    expect(after.game).toBeNull();
    expect(after.side!.stage).toBe("playing");
  });

  it("seats the same players again for the next round", async () => {
    await openLobby(party.host, "trivia");
    for (const g of party.guests.slice(0, 2)) await sit(g);
    await party.call(party.host, "POST", url("/start"));
    for (let step = 0; step < 40; step += 1) {
      const current = (await view(party.host)).game!;
      if (current.stage === "finished") break;
      await party.call(party.host, "POST", url("/advance"), { seq: current.seq });
    }
    await party.call(
      party.host,
      "DELETE",
      `/api/rooms/${code}/members/${party.guests[1]!.userId}`
    );
    expect((await openLobby(party.host, "trivia")).statusCode).toBe(201);
    expect((await view(party.host)).game!.seats.map((s) => s.userId)).toEqual([
      party.guests[0]!.userId,
    ]);
  });

  it("lets the host set the speaking time in the waiting room, within limits", async () => {
    await openLobby(party.host, "werewolf");
    const guest = party.guests[0]!;
    await sit(guest);
    const set = (user: TestUser, speechSeconds: number) =>
      party.call(user, "POST", url("/options"), { speechSeconds });

    expect((await view(guest)).game!.options.speechSeconds).toBe(60);
    expect((await set(guest, 90)).statusCode).toBe(403);
    expect((await set(party.host, 5)).statusCode).toBe(400);
    expect((await set(party.host, 900)).statusCode).toBe(400);
    const changed = await set(party.host, 90);
    expect(changed.statusCode).toBe(200);
    expect((await view(guest)).game!.options.speechSeconds).toBe(90);

    // Once the game runs the setting is fixed.
    for (const g of party.guests.slice(1)) await sit(g);
    await party.call(party.host, "POST", url("/start"));
    expect((await set(party.host, 30)).statusCode).toBe(409);
  });

  it("keeps the wolves waiting until they chose the same victim", async () => {
    await openLobby(party.host, "werewolf");
    for (const g of party.guests) await sit(g);
    await party.call(party.host, "POST", url("/start"));
    const reveal = (await view(party.host)).game!;
    await party.call(party.host, "POST", url("/advance"), { seq: reveal.seq });

    const roles = new Map<string, string>();
    for (const g of party.guests) {
      roles.set(g.userId, ((await view(g)).game!.play as WerewolfView).myRole!);
    }
    const wolves = party.guests.filter((g) => roles.get(g.userId) === "werewolf");
    const prey = party.guests.filter((g) => roles.get(g.userId) !== "werewolf");
    const vote = async (wolf: TestUser, target: TestUser) => {
      const seq = (await view(wolf)).game!.seq;
      return party.call(wolf, "POST", url("/actions"), {
        seq,
        action: { type: "wolf_vote", targetUserId: target.userId },
      });
    };
    // The first night may start with a guard; let the host move past roles that are not the pack.
    for (let guard = 0; guard < 4; guard += 1) {
      const play = (await view(wolves[0]!)).game!.play as WerewolfView;
      if (play.phase === "night_wolf") break;
      await party.call(party.host, "POST", url("/advance"), { seq: (await view(wolves[0]!)).game!.seq });
    }
    await vote(wolves[0]!, prey[0]!);
    await vote(wolves[1]!, prey[1]!);
    const split = (await view(wolves[0]!)).game!.play as WerewolfView;
    expect(split.phase).toBe("night_wolf");
    expect(split.wolves!.disagree).toBe(true);

    await vote(wolves[1]!, prey[0]!);
    const agreed = (await view(wolves[0]!)).game!.play as WerewolfView;
    expect(agreed.phase).not.toBe("night_wolf");
  });

  it("lets unseated players join and play concurrent games while blocking double-seating", async () => {
    const p1 = party.guests.slice(0, 4);
    const p2 = party.guests.slice(4, 6);

    const g1 = (await openLobby(party.host, "undercover")).json().data.game!;
    for (const g of p1) {
      expect((await party.call(g, "POST", url(`/seat?gameId=${g1.gameId}`))).statusCode).toBe(200);
    }
    expect((await party.call(party.host, "POST", url(`/start?gameId=${g1.gameId}`))).statusCode).toBe(200);

    // Unseated players can open/join another game concurrently.
    const g2 = (await openLobby(party.host, "trivia")).json().data.game!;
    expect(g2.gameId).not.toBe(g1.gameId);

    // Player already seated in g1 cannot take a seat in g2.
    const doubleSeat = await party.call(p1[0]!, "POST", url(`/seat?gameId=${g2.gameId}`));
    expect(doubleSeat.statusCode).toBe(409);
    expect(doubleSeat.json().error.messageKey).toBe("games.error.alreadyInGame");

    // Unseated players p2 can sit and start g2 while g1 is running.
    for (const g of p2) {
      expect((await party.call(g, "POST", url(`/seat?gameId=${g2.gameId}`))).statusCode).toBe(200);
    }
    expect((await party.call(party.host, "POST", url(`/start?gameId=${g2.gameId}`))).statusCode).toBe(200);

    const envelope = await view(p2[0]!);
    expect(envelope.games).toHaveLength(2);
    expect(envelope.game!.gameId).toBe(g2.gameId);

    // Room snapshot reports active memberGames for lobby status display.
    const roomSnap = (await party.call(party.host, "GET", `/api/rooms/${code}`)).json().data as {
      memberGames: Record<string, string>;
    };
    expect(roomSnap.memberGames[p1[0]!.userId]).toBe("undercover");
    expect(roomSnap.memberGames[p2[0]!.userId]).toBe("trivia");
    expect(roomSnap.memberGames[party.host.userId]).toBeUndefined();
  });
});
