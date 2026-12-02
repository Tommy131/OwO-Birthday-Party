import { afterEach, describe, expect, it } from "vitest";
import type { ArtworkItem } from "../../../src/domain/drawing.js";
import type { DrawChainView, GameEnvelope } from "../../../src/domain/gameViews.js";
import { createTestParty, type TestParty } from "../support/testApp.js";

describe("Draw Chain + Artworks API integration", () => {
  let party: TestParty | null = null;

  afterEach(async () => {
    await party?.close();
    party = null;
  });

  it("translates what players type, without holding up the match", async () => {
    party = await createTestParty({
      guests: 3,
      deps: {
        analystPort: {
          checkHealth: async () => true,
          narrateProgress: async (s) => ({ text: "", source: "template-fallback", locale: s.locale }),
          translateText: async (text) => ({ "zh-CN": `译:${text}` }),
        },
      },
    });
    const players = party.guests;
    const roomCode = await party.openRoom(players);
    const url = `/api/rooms/${roomCode}/game`;
    await party.call(party.host, "POST", `${url}/lobby`, { kind: "draw_chain" });
    for (const player of players) await party.call(player, "POST", `${url}/seat`);
    await party.call(party.host, "POST", `${url}/start`);
    for (const player of players) {
      const game = (await party.call(player, "GET", url)).json().data.game;
      await party.call(player, "POST", `${url}/actions`, {
        seq: game.seq,
        action: { type: "draw_chain_submit_text", text: `Cake from ${player.name}` },
      });
    }
    await party.built.partyGameService.translationsSettled();
    const play = (await party.call(players[0]!, "GET", url)).json().data.game.play as DrawChainView;
    expect(play.myAssignment?.previousTranslated).toBe(true);
    expect(play.myAssignment?.previousLocalized?.["zh-CN"]).toBe(
      `译:${play.myAssignment?.previousText}`
    );
  });

  it("runs a full 3-player Draw Chain match and archives all drawings into the room gallery", async () => {
    let now = 1_000_000;
    party = await createTestParty({
      guests: 3,
      deps: {
        gameEnv: () => ({ rng: () => 0.1, now }),
      },
    });
    const [alice, bob, clara] = party.guests;
    if (!alice || !bob || !clara) throw new Error("Expected 3 guests");

    const roomCode = await party.openRoom([alice, bob, clara]);
    const open = await party.call(party.host, "POST", `/api/rooms/${roomCode}/game/lobby`, {
      kind: "draw_chain",
    });
    expect(open.statusCode).toBe(201);
    const gameId = open.json().data.game.gameId as string;

    for (const player of [alice, bob, clara]) {
      await party.call(player, "POST", `/api/rooms/${roomCode}/game/seat?gameId=${gameId}`);
    }
    const start = await party.call(
      party.host,
      "POST",
      `/api/rooms/${roomCode}/game/start?gameId=${gameId}`
    );
    expect(start.statusCode).toBe(200);

    // Step 1: all 3 players write secret prompts.
    for (const player of [alice, bob, clara]) {
      const g = await party.call(player, "GET", `/api/rooms/${roomCode}/game?gameId=${gameId}`);
      const seq = (g.json().data as GameEnvelope).game!.seq;
      const res = await party.call(player, "POST", `/api/rooms/${roomCode}/game/actions`, {
        seq,
        gameId,
        action: { type: "draw_chain_submit_text", text: `Birthday cake by ${player.name}` },
      });
      expect(res.statusCode).toBe(200);
    }

    // Step 2: all 3 players draw (draft + submit).
    for (const player of [alice, bob, clara]) {
      const g = await party.call(player, "GET", `/api/rooms/${roomCode}/game?gameId=${gameId}`);
      const game = (g.json().data as GameEnvelope).game!;
      const play = game.play as DrawChainView;
      expect(play.phase).toBe("draw_step");
      expect(play.myAssignment?.previousText).toContain("Birthday cake");

      const stroke = {
        id: `s-${player.userId}`,
        color: "#C2185B",
        width: 0.012,
        points: [
          { x: 0.15, y: 0.25 },
          { x: 0.75, y: 0.65 },
        ],
      };
      const draft = await party.call(player, "POST", `/api/rooms/${roomCode}/game/draw`, {
        gameId,
        op: { op: "upsert_stroke", stroke },
      });
      expect(draft.statusCode).toBe(200);

      const submit = await party.call(player, "POST", `/api/rooms/${roomCode}/game/actions`, {
        seq: game.seq,
        gameId,
        action: { type: "draw_chain_submit_drawing", strokes: [stroke] },
      });
      expect(submit.statusCode).toBe(200);
    }

    // All 3 drawings from Step 2 are automatically archived under gameKind: "draw_chain".
    const artworksRes = await party.call(alice, "GET", `/api/rooms/${roomCode}/artworks`);
    expect(artworksRes.statusCode).toBe(200);
    const artworks = artworksRes.json().data.artworks as ArtworkItem[];
    expect(artworks).toHaveLength(3);
    expect(artworks.every((a) => a.gameKind === "draw_chain" && a.stepIndex === 2)).toBe(true);

    // Step 3: all 3 players guess the drawing they received -> moves into reveal!
    for (const player of [alice, bob, clara]) {
      const g = await party.call(player, "GET", `/api/rooms/${roomCode}/game?gameId=${gameId}`);
      const game = (g.json().data as GameEnvelope).game!;
      const play = game.play as DrawChainView;
      expect(play.phase).toBe("guess_step");
      expect(play.myAssignment?.previousStrokes).toHaveLength(1);

      const res = await party.call(player, "POST", `/api/rooms/${roomCode}/game/actions`, {
        seq: game.seq,
        gameId,
        action: { type: "draw_chain_submit_text", text: `Guess from ${player.name}` },
      });
      expect(res.statusCode).toBe(200);
    }

    // The reveal needs no host: pages turn as their time runs out.
    const stage = async () => {
      const g = await party!.call(alice, "GET", `/api/rooms/${roomCode}/game?gameId=${gameId}`);
      return (g.json().data as GameEnvelope).game!;
    };
    for (let i = 0; i < 40 && (await stage()).play!.kind === "draw_chain"; i += 1) {
      if (((await stage()).play as DrawChainView).phase !== "reveal") break;
      now += 60_000;
      party.built.partyGameService.sweep();
    }
    const voting = await stage();
    expect((voting.play as DrawChainView).phase).toBe("gallery_vote");
    await party.call(party.host, "POST", `/api/rooms/${roomCode}/game/advance`, {
      seq: voting.seq,
    });

    const finalRes = await party.call(
      alice,
      "GET",
      `/api/rooms/${roomCode}/game?gameId=${gameId}`
    );
    const finalPlay = (finalRes.json().data as GameEnvelope).game?.play as DrawChainView;
    expect(finalPlay.phase).toBe("game_over");
    expect(finalPlay.revealedBooks).toHaveLength(3);
  });
});
