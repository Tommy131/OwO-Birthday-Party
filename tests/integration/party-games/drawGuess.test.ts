import { afterEach, describe, expect, it } from "vitest";
import type { DrawGuessView, GameEnvelope } from "../../../src/domain/gameViews.js";
import type { ArtworkItem } from "../../../src/domain/drawing.js";
import { createTestParty, type TestParty } from "../support/testApp.js";

describe("Draw & Guess + Artworks API integration", () => {
  let party: TestParty | null = null;

  afterEach(async () => {
    await party?.close();
    party = null;
  });

  it("plays a Draw & Guess round, archives artwork on round completion, and serves SVG & HTML exports", async () => {
    let now = 1_000_000;
    party = await createTestParty({
      guests: 2,
      deps: {
        gameEnv: () => ({ rng: () => 0.1, now }),
      },
    });
    const [alice, bob] = party.guests;
    if (!alice || !bob) throw new Error("Expected 2 guests");

    const roomCode = await party.openRoom([alice, bob]);

    const open = await party.call(party.host, "POST", `/api/rooms/${roomCode}/game/lobby`, {
      kind: "draw_guess",
    });
    expect(open.statusCode).toBe(201);
    const gameId = open.json().data.game.gameId as string;

    await party.call(alice, "POST", `/api/rooms/${roomCode}/game/seat?gameId=${gameId}`);
    await party.call(bob, "POST", `/api/rooms/${roomCode}/game/seat?gameId=${gameId}`);
    const started = await party.call(
      party.host,
      "POST",
      `/api/rooms/${roomCode}/game/start?gameId=${gameId}`
    );
    expect(started.statusCode).toBe(200);

    // Host (unseated) peeks via godView to discover drawer & word; guesser view must hide secretWord.
    const hostGod = await party.call(
      party.host,
      "GET",
      `/api/rooms/${roomCode}/game?godView=1&gameId=${gameId}`
    );
    const godPlay = (hostGod.json().data as GameEnvelope).game?.play as DrawGuessView;
    expect(godPlay.kind).toBe("draw_guess");
    expect(godPlay.phase).toBe("choosing");

    const drawer = godPlay.drawerUserId === alice.userId ? alice : bob;
    const guesser = godPlay.drawerUserId === alice.userId ? bob : alice;

    // The drawer picks one of the offered words.
    const chosen = await party.call(drawer, "POST", `/api/rooms/${roomCode}/game/actions`, {
      seq: hostGod.json().data.game.seq,
      gameId,
      action: { type: "draw_guess_choose", index: 0 },
    });
    expect(chosen.statusCode).toBe(200);
    const secret = (chosen.json().data as GameEnvelope).game?.play as DrawGuessView;

    const guesserRes = await party.call(
      guesser,
      "GET",
      `/api/rooms/${roomCode}/game?gameId=${gameId}`
    );
    const guesserView = (guesserRes.json().data as GameEnvelope).game;
    const guesserPlay = guesserView?.play as DrawGuessView;
    expect(guesserPlay.secretWord).toBeNull();
    expect(guesserPlay.canGuess).toBe(true);

    // Drawer pushes a stroke; guesser cannot draw.
    const forbiddenDraw = await party.call(guesser, "POST", `/api/rooms/${roomCode}/game/draw`, {
      gameId,
      op: {
        op: "upsert_stroke",
        stroke: { id: "bad", color: "#1F2937", width: 0.01, points: [{ x: 0.1, y: 0.1 }] },
      },
    });
    expect(forbiddenDraw.statusCode).toBe(409);

    const okDraw = await party.call(drawer, "POST", `/api/rooms/${roomCode}/game/draw`, {
      gameId,
      op: {
        op: "upsert_stroke",
        stroke: {
          id: "stroke-1",
          color: "#C2185B",
          width: 0.012,
          points: [
            { x: 0.2, y: 0.3 },
            { x: 0.6, y: 0.7 },
          ],
        },
      },
    });
    expect(okDraw.statusCode).toBe(200);
    expect(okDraw.json().data.strokesCount).toBe(1);

    // Wrong guess keeps phase in drawing.
    const wrongGuess = await party.call(guesser, "POST", `/api/rooms/${roomCode}/game/actions`, {
      seq: guesserView!.seq,
      gameId,
      action: { type: "draw_guess_submit", text: "not the right word" },
    });
    expect(wrongGuess.statusCode).toBe(200);
    const afterWrong = (wrongGuess.json().data as GameEnvelope).game?.play as DrawGuessView;
    expect(afterWrong.phase).toBe("drawing");

    // Correct guess in Chinese solves the round and triggers artwork archival.
    now += 5000;
    const rightGuess = await party.call(guesser, "POST", `/api/rooms/${roomCode}/game/actions`, {
      seq: guesserView!.seq,
      gameId,
      action: { type: "draw_guess_submit", text: secret.secretWord!["zh-CN"] },
    });
    expect(rightGuess.statusCode).toBe(200);
    const afterRight = (rightGuess.json().data as GameEnvelope).game?.play as DrawGuessView;
    expect(afterRight.phase).toBe("round_reveal");
    expect(afterRight.scores[guesser.userId]).toBeGreaterThan(50);
    expect(afterRight.revealedWord).toEqual(secret.secretWord);

    // Artwork gallery endpoint returns the archived drawing, SVG image, and HTML export.
    const artworksRes = await party.call(guesser, "GET", `/api/rooms/${roomCode}/artworks`);
    expect(artworksRes.statusCode).toBe(200);
    const artworks = artworksRes.json().data.artworks as ArtworkItem[];
    expect(artworks).toHaveLength(1);
    expect(artworks[0]?.roundNumber).toBe(1);
    expect(artworks[0]?.solved).toBe(true);
    expect(artworks[0]?.artistUserId).toBe(drawer.userId);

    const svgRes = await party.call(
      guesser,
      "GET",
      `/api/rooms/${roomCode}/artworks/${artworks[0]!.id}/image.svg?download=1`
    );
    expect(svgRes.statusCode).toBe(200);
    expect(svgRes.headers["content-type"]).toContain("image/svg+xml");
    expect(svgRes.headers["content-disposition"]).toContain("attachment");
    expect(svgRes.body).toContain("<polyline");

    const exportRes = await party.call(
      guesser,
      "GET",
      `/api/rooms/${roomCode}/artworks/export`
    );
    expect(exportRes.statusCode).toBe(200);
    expect(exportRes.headers["content-type"]).toContain("text/html");
    expect(exportRes.body).toContain(drawer.name);
  });
});
