import { describe, expect, it } from "vitest";
import {
  advanceDrawChain,
  applyDrawChainAction,
  applyDrawChainCanvasOp,
  bookIndexForPlayer,
  createDrawChain,
  endChainReveal,
  judgesOf,
  NORMAL_PACE,
  QUICK_PACE,
  revealPace,
  typedTexts,
  withTranslation,
  REVEAL_SUSPENSE_MS,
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

  it("quickens the reveal for a big table", () => {
    expect(revealPace(6)).toBe(NORMAL_PACE);
    expect(revealPace(7)).toBe(QUICK_PACE);
  });

  it("attaches a translation to the sentence it was made from, keeping the original", () => {
    let state = createDrawChain(SEATS, WORDS, env(0), 45);
    for (const p of state.players) {
      const res = applyDrawChainAction(
        state,
        p.userId,
        { type: "draw_chain_submit_text", text: `Prompt ${p.userId}` },
        env(1_000)
      );
      if (res.ok) state = res.state;
    }
    const [first] = typedTexts(state, 1);
    state = withTranslation(state, first!, { "zh-CN": "提示" });
    expect(state.books[first!.bookIndex]!.entries[0]).toMatchObject({
      text: first!.text,
      translated: true,
      localized: { "zh-CN": "提示", en: first!.text },
    });
    expect(typedTexts(state, 1)).toHaveLength(2);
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
    const page = () => projectDrawChain(state, { userId: null, godView: false });
    expect(page().revealedBooks[0]?.entries).toHaveLength(1);
    // The reveal runs on its own clock.
    expect(state.autoAdvanceAt).toBe(70_000 + REVEAL_SUSPENSE_MS + NORMAL_PACE.promptMs);

    state = advanceDrawChain(state, env(80_000));
    state = advanceDrawChain(state, env(80_500));
    expect(page().revealedBooks[0]?.entries).toHaveLength(3);
    expect(state.timerEndsAt).toBe(80_500 + REVEAL_SUSPENSE_MS + NORMAL_PACE.voteMs);

    // Everybody but the author judges; the counts stay secret until all have.
    const author = state.books[0]!.entries[2]!.authorUserId;
    const [a, b] = judgesOf(state);
    expect(judgesOf(state)).toHaveLength(2);
    expect(
      applyDrawChainAction(
        state,
        author,
        { type: "draw_chain_judge", matched: true },
        env(81_000)
      ).ok
    ).toBe(false);
    expect(endChainReveal(state, env(81_000))).toBeNull();
    const judge = (userId: string, matched: boolean) => {
      const res = applyDrawChainAction(
        state,
        userId,
        { type: "draw_chain_judge", matched },
        env(81_000)
      );
      if (!res.ok) throw new Error(res.reason);
      state = res.state;
    };
    judge(a!, true);
    expect(page().tallies).toEqual({});
    expect(page().judging).toMatchObject({ open: true, progress: { submitted: 1, total: 2 } });
    judge(b!, true);
    expect(page().judging).toMatchObject({ open: false });
    expect(page().tallies["0:3"]).toEqual({ yes: 2, no: 0 });
    expect(state.verdicts["0:3"]).toBe(true);
    expect(state.autoAdvanceAt).toBe(81_000 + NORMAL_PACE.resultMs);
    expect(endChainReveal(state, env(82_000))?.phase).toBe("gallery_vote");

    // Next book: a vote that runs out of time counts the silent as abstentions.
    state = advanceDrawChain(state, env(86_000));
    expect(state.revealBookIndex).toBe(1);
    state = advanceDrawChain(state, env(87_000));
    state = advanceDrawChain(state, env(88_000));
    state = advanceDrawChain(state, env(120_000));
    expect(state.judgeClosed).toBe(true);
    expect(state.revealEntryIndex).toBe(2);
    expect(state.verdicts["1:3"]).toBeUndefined();

    for (let i = 0; state.phase === "reveal" && i < 20; i += 1) {
      state = advanceDrawChain(state, env(81_000 + i));
    }
    expect(state.phase).toBe("gallery_vote");
    expect(state.gallery).toHaveLength(3);
    state = advanceDrawChain(state, env(90_000));
    expect(state.phase).toBe("game_over");
    expect(page().revealedBooks).toHaveLength(3);
  });
});
