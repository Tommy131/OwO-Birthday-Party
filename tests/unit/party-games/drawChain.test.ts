import { describe, expect, it } from "vitest";
import {
  advanceDrawChain,
  applyDrawChainAction,
  applyDrawChainCanvasOp,
  bookIndexForPlayer,
  createDrawChain,
} from "../../../server/features/party-games/domain/drawChain.js";
import type { DrawGuessWordItem } from "../../../server/features/party-games/domain/drawGuess.js";
import { projectDrawChain } from "../../../server/features/party-games/domain/views.js";
import type { EngineEnv } from "../../../server/features/party-games/domain/common.js";
import type { GameSeat } from "../../../src/domain/gameViews.js";

const SEATS: GameSeat[] = [
  { userId: "u1", name: "Alice", seat: 1 },
  { userId: "u2", name: "Bob", seat: 2 },
  { userId: "u3", name: "Clara", seat: 3 },
];

const WORDS: DrawGuessWordItem[] = [
  {
    id: "cake",
    category: { en: "Party", "zh-CN": "派对", de: "Party", id: "Pesta" },
    word: { en: "Cake", "zh-CN": "蛋糕", de: "Torte", id: "Kue" },
  },
];

const env = (now = 1_000_000): EngineEnv => ({ rng: () => 0.1, now });

describe("Draw Chain domain engine", () => {
  it("rotates book indices cleanly around the player ring", () => {
    expect(bookIndexForPlayer(3, 0, 1)).toBe(0);
    expect(bookIndexForPlayer(3, 0, 2)).toBe(1);
    expect(bookIndexForPlayer(3, 2, 2)).toBe(0);
    expect(bookIndexForPlayer(3, 1, 3)).toBe(0);
  });

  it("isolates private books during active steps and advances through write -> draw -> guess -> reveal -> game_over", () => {
    let state = createDrawChain(SEATS, WORDS, env(10_000), 45);
    expect(state.phase).toBe("write_prompt");
    expect(state.totalSteps).toBe(3);

    // Audience sees no books during active steps.
    const audienceBefore = projectDrawChain(state, { userId: null, godView: false });
    expect(audienceBefore.revealedBooks).toEqual([]);
    expect(audienceBefore.myAssignment).toBeNull();

    // Concurrent text submissions do not bump step until the last player submits.
    for (let i = 0; i < state.players.length; i += 1) {
      const p = state.players[i]!;
      const res = applyDrawChainAction(
        state,
        p.userId,
        { type: "draw_chain_submit_text", text: `Prompt from ${p.name}` },
        env(11_000 + i * 100)
      );
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      state = res.state;
      if (i < state.players.length - 1) {
        expect(state.phase).toBe("write_prompt");
      }
    }

    expect(state.phase).toBe("draw_step");
    expect(state.stepNumber).toBe(2);

    // Each player sees only the previous text of their assigned book.
    for (let i = 0; i < state.players.length; i += 1) {
      const p = state.players[i]!;
      const view = projectDrawChain(state, { userId: p.userId, godView: false });
      const expectedBookIdx = bookIndexForPlayer(state.players.length, i, 2);
      expect(view.myAssignment?.bookIndex).toBe(expectedBookIdx);
      expect(view.myAssignment?.previousText).toBe(
        `Prompt from ${state.players[expectedBookIdx]!.name}`
      );
      expect(view.revealedBooks).toEqual([]);
    }

    // Two players submit drawings, one player only saves a draft before timeout!
    const p0 = state.players[0]!;
    const p1 = state.players[1]!;
    const p2 = state.players[2]!;
    const stroke = {
      id: "s1",
      color: "#C2185B",
      width: 0.01,
      points: [
        { x: 0.1, y: 0.2 },
        { x: 0.4, y: 0.5 },
      ],
    };

    const draftRes = applyDrawChainCanvasOp(state, p2.userId, {
      op: "upsert_stroke",
      stroke,
    });
    expect(draftRes.ok).toBe(true);
    if (!draftRes.ok) return;
    state = draftRes.state;

    for (const p of [p0, p1]) {
      const res = applyDrawChainAction(
        state,
        p.userId,
        { type: "draw_chain_submit_drawing", strokes: [stroke] },
        env(20_000)
      );
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      state = res.state;
    }
    expect(state.phase).toBe("draw_step");

    // Timeout finalizes step 2 and preserves p2's draft drawing!
    state = advanceDrawChain(state, env(60_000));
    expect(state.phase).toBe("guess_step");
    expect(state.stepNumber).toBe(3);

    // Players guess what they see.
    for (const p of state.players) {
      const view = projectDrawChain(state, { userId: p.userId, godView: false });
      expect(view.myAssignment?.previousStrokes).toHaveLength(1);
      const res = applyDrawChainAction(
        state,
        p.userId,
        { type: "draw_chain_submit_text", text: `Guess by ${p.name}` },
        env(70_000)
      );
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      state = res.state;
    }

    expect(state.phase).toBe("reveal");
    expect(state.revealBookIndex).toBe(0);
    const reveal0 = projectDrawChain(state, { userId: null, godView: false });
    expect(reveal0.revealedBooks).toHaveLength(1);
    expect(reveal0.revealedBooks[0]?.entries).toHaveLength(3);

    state = advanceDrawChain(state, env(80_000));
    expect(state.revealBookIndex).toBe(1);
    state = advanceDrawChain(state, env(81_000));
    expect(state.revealBookIndex).toBe(2);
    state = advanceDrawChain(state, env(82_000));
    expect(state.phase).toBe("game_over");
    const finalView = projectDrawChain(state, { userId: null, godView: false });
    expect(finalView.revealedBooks).toHaveLength(3);
  });
});
