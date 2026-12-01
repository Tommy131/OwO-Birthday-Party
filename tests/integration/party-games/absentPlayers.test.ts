import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GameEnvelope } from "../../../src/domain/gameViews.js";
import { ABSENT_GRACE_MS } from "../../../server/features/party-games/application/partyGameService.js";
import { createTestParty, type TestParty, type TestUser } from "../support/testApp.js";

describe("A match does not wait for players who left", () => {
  let party: TestParty;
  let code: string;
  let skew = 0;

  beforeEach(async () => {
    skew = 0;
    party = await createTestParty({
      guests: 5,
      deps: { gameEnv: () => ({ rng: Math.random, now: Date.now() + skew, minSpeechMs: 0 }) },
    });
    code = await party.openRoom();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await party.close();
  });

  const url = (suffix = "") => `/api/rooms/${code}/game${suffix}`;
  const view = async (user: TestUser) =>
    ((await party.call(user, "GET", url())).json().data as GameEnvelope).game!;
  const sweep = () => party.built.partyGameService.sweep();

  async function startUndercover(): Promise<TestUser[]> {
    const players = party.guests.slice(0, 4);
    await party.call(party.host, "POST", url("/lobby"), { kind: "undercover" });
    for (const g of players) await party.call(g, "POST", url("/seat"));
    expect((await party.call(party.host, "POST", url("/start"))).statusCode).toBe(200);
    return players;
  }

  it("skips the peek phase when every player who has not looked is gone", async () => {
    const players = await startUndercover();
    expect((await view(players[0]!)).play).toMatchObject({ phase: "peek" });

    sweep(); // first sighting without a connection
    expect((await view(players[0]!)).play).toMatchObject({ phase: "peek" });
    skew += ABSENT_GRACE_MS - 1_000;
    sweep();
    expect((await view(players[0]!)).play).toMatchObject({ phase: "peek" });

    skew += 2_000;
    sweep();
    expect((await view(players[0]!)).play).toMatchObject({ phase: "clue" });
  });

  it("keeps waiting while somebody who is still needed is connected", async () => {
    const players = await startUndercover();
    vi.spyOn(party.built.realtimeHub, "onlineUsers").mockReturnValue([players[0]!.userId]);
    sweep();
    skew += ABSENT_GRACE_MS + 5_000;
    sweep();
    expect((await view(players[0]!)).play).toMatchObject({ phase: "peek" });

    // The connected player has looked; only absent players are left to wait for.
    expect((await party.call(players[0]!, "POST", url("/actions"), {
      seq: (await view(players[0]!)).seq,
      action: { type: "peek_done" },
    })).statusCode).toBe(200);
    sweep();
    expect((await view(players[0]!)).play).toMatchObject({ phase: "clue" });
  });

  it("forgives a short disconnect", async () => {
    const players = await startUndercover();
    const online = vi.spyOn(party.built.realtimeHub, "onlineUsers").mockReturnValue([]);
    sweep();
    skew += ABSENT_GRACE_MS - 5_000;
    online.mockReturnValue(players.map((p) => p.userId)); // everybody is back
    sweep();
    online.mockReturnValue([]);
    skew += 10_000; // gone again, but the clock restarted
    sweep();
    expect((await view(players[0]!)).play).toMatchObject({ phase: "peek" });
  });

  it("closes a user's sockets when they sign out", () => {
    const close = vi.fn();
    const hub = party.built.realtimeHub as unknown as {
      rooms: Map<string, Map<string, Set<{ close: typeof close }>>>;
    };
    hub.rooms.set("X", new Map([["u1", new Set([{ close }])]]));
    party.built.realtimeHub.disconnectEverywhere("u1");
    expect(close).toHaveBeenCalledWith(4001, "Signed out");
    hub.rooms.delete("X");
  });
});
