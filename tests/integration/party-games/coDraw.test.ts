import { afterEach, describe, expect, it } from "vitest";
import type { ArtworkItem } from "../../../src/domain/drawing.js";
import type { CoDrawView, GameEnvelope } from "../../../src/domain/gameViews.js";
import { createTestParty, type TestParty } from "../support/testApp.js";

describe("Co-Draw Mural + Artworks API integration", () => {
  let party: TestParty | null = null;

  afterEach(async () => {
    await party?.close();
    party = null;
  });

  it("lets multiple players draw concurrently, protects per-author Undo, and archives the joint artwork", async () => {
    party = await createTestParty({ guests: 2 });
    const [alice, bob] = party.guests;
    if (!alice || !bob) throw new Error("Expected 2 guests");

    const roomCode = await party.openRoom([alice, bob]);
    const open = await party.call(party.host, "POST", `/api/rooms/${roomCode}/game/lobby`, {
      kind: "co_draw",
    });
    expect(open.statusCode).toBe(201);
    const gameId = open.json().data.game.gameId as string;

    await party.call(alice, "POST", `/api/rooms/${roomCode}/game/seat?gameId=${gameId}`);
    await party.call(bob, "POST", `/api/rooms/${roomCode}/game/seat?gameId=${gameId}`);
    const start = await party.call(
      party.host,
      "POST",
      `/api/rooms/${roomCode}/game/start?gameId=${gameId}`
    );
    expect(start.statusCode).toBe(200);

    // Alice and Bob both draw on the shared canvas.
    await party.call(alice, "POST", `/api/rooms/${roomCode}/game/draw`, {
      gameId,
      op: {
        op: "upsert_stroke",
        stroke: {
          id: "alice-1",
          color: "#C2185B",
          width: 0.012,
          points: [
            { x: 0.1, y: 0.2 },
            { x: 0.4, y: 0.5 },
          ],
        },
      },
    });
    await party.call(bob, "POST", `/api/rooms/${roomCode}/game/draw`, {
      gameId,
      op: {
        op: "upsert_stroke",
        stroke: {
          id: "bob-1",
          color: "#0284C7",
          width: 0.012,
          points: [
            { x: 0.6, y: 0.2 },
            { x: 0.9, y: 0.6 },
          ],
        },
      },
    });
    await party.call(alice, "POST", `/api/rooms/${roomCode}/game/draw`, {
      gameId,
      op: {
        op: "upsert_stroke",
        stroke: {
          id: "alice-2",
          color: "#15803D",
          width: 0.012,
          points: [{ x: 0.3, y: 0.7 }],
        },
      },
    });

    // Alice undoes her latest stroke; Bob's stroke stays untouched.
    const undoRes = await party.call(alice, "POST", `/api/rooms/${roomCode}/game/draw`, {
      gameId,
      op: { op: "undo" },
    });
    expect(undoRes.statusCode).toBe(200);
    expect(undoRes.json().data.strokesCount).toBe(2);

    // Host finishes the mural.
    const gameBefore = await party.call(
      party.host,
      "GET",
      `/api/rooms/${roomCode}/game?audience=1&gameId=${gameId}`
    );
    const seq = (gameBefore.json().data as GameEnvelope).game!.seq;
    const finish = await party.call(
      party.host,
      "POST",
      `/api/rooms/${roomCode}/game/advance?gameId=${gameId}`,
      { seq }
    );
    expect(finish.statusCode).toBe(200);
    const play = (finish.json().data as GameEnvelope).game?.play as CoDrawView;
    expect(play.phase).toBe("game_over");
    expect(play.contributorIds).toEqual([alice.userId, bob.userId]);

    // Collaborative artwork is saved in /api/rooms/:code/artworks with both contributors.
    const artworksRes = await party.call(alice, "GET", `/api/rooms/${roomCode}/artworks`);
    expect(artworksRes.statusCode).toBe(200);
    const artworks = artworksRes.json().data.artworks as ArtworkItem[];
    expect(artworks).toHaveLength(1);
    expect(artworks[0]?.gameKind).toBe("co_draw");
    expect(artworks[0]?.artistName).toContain(alice.name);
    expect(artworks[0]?.artistName).toContain(bob.name);
    expect(artworks[0]?.strokes).toHaveLength(2);
  });
});
