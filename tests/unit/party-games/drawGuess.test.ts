import { describe, expect, it } from "vitest";
import {
  advanceDrawGuess,
  applyDrawGuessAction,
  applyDrawGuessCanvasOp,
  createDrawGuess,
  currentDrawerId,
  isCorrectGuess,
  normalizeGuessText,
  type DrawGuessWordItem,
} from "../../../server/features/party-games/domain/drawGuess.js";
import { projectDrawGuess } from "../../../server/features/party-games/domain/views.js";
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
    word: {
      en: "Birthday cake",
      "zh-CN": "生日蛋糕",
      de: "Geburtstagstorte",
      id: "Kue ulang tahun",
    },
    aliases: ["cake", "蛋糕"],
  },
  {
    id: "headphones",
    category: { en: "Music", "zh-CN": "音乐", de: "Musik", id: "Musik" },
    word: {
      en: "Headphones",
      "zh-CN": "头戴耳机",
      de: "Kopfhörer",
      id: "Headphone",
    },
  },
  {
    id: "cat",
    category: { en: "Animal", "zh-CN": "动物", de: "Tier", id: "Hewan" },
    word: { en: "Cat", "zh-CN": "小猫", de: "Katze", id: "Kucing" },
  },
];

function makeEnv(now = 1_000_000): EngineEnv {
  return { rng: () => 0.1, now };
}

describe("Draw & Guess domain engine", () => {
  it("normalizes diacritics, casing, and punctuation for 4-language guessing", () => {
    expect(normalizeGuessText("  Kopfhörer! ")).toBe("kopfhorer");
    expect(isCorrectGuess("kopfhorer", WORDS[1]!)).toBe(true);
    expect(isCorrectGuess("生日蛋糕", WORDS[0]!)).toBe(true);
    expect(isCorrectGuess("kue ulang tahun", WORDS[0]!)).toBe(true);
    expect(isCorrectGuess("CAKE!", WORDS[0]!)).toBe(true);
    expect(isCorrectGuess("pizza", WORDS[0]!)).toBe(false);
  });

  it("hides secretWord from guessers and audience during drawing, reveals to drawer and godView", () => {
    const state = createDrawGuess(SEATS, WORDS, makeEnv(), 60);
    const drawerId = currentDrawerId(state);
    const guesserId = SEATS.find((s) => s.userId !== drawerId)!.userId;

    const drawerView = projectDrawGuess(state, { userId: drawerId, godView: false });
    expect(drawerView.canDraw).toBe(true);
    expect(drawerView.canGuess).toBe(false);
    expect(drawerView.secretWord).toEqual(state.currentWord.word);
    expect(drawerView.revealedWord).toBeNull();

    const guesserView = projectDrawGuess(state, { userId: guesserId, godView: false });
    expect(guesserView.canDraw).toBe(false);
    expect(guesserView.canGuess).toBe(true);
    expect(guesserView.secretWord).toBeNull();
    expect(guesserView.revealedWord).toBeNull();

    const audienceView = projectDrawGuess(state, { userId: null, godView: false });
    expect(audienceView.canDraw).toBe(false);
    expect(audienceView.canGuess).toBe(false);
    expect(audienceView.secretWord).toBeNull();

    const godView = projectDrawGuess(state, { userId: null, godView: true });
    expect(godView.secretWord).toEqual(state.currentWord.word);
  });

  it("allows only the active drawer to mutate strokes and rejects drawer guesses", () => {
    let state = createDrawGuess(SEATS, WORDS, makeEnv(), 60);
    const drawerId = currentDrawerId(state);
    const guesserId = SEATS.find((s) => s.userId !== drawerId)!.userId;

    const badDraw = applyDrawGuessCanvasOp(state, guesserId, {
      op: "upsert_stroke",
      stroke: { id: "s1", color: "#C2185B", width: 0.01, points: [{ x: 0.1, y: 0.2 }] },
    });
    expect(badDraw.ok).toBe(false);

    const goodDraw = applyDrawGuessCanvasOp(state, drawerId, {
      op: "upsert_stroke",
      stroke: { id: "s1", color: "#C2185B", width: 0.01, points: [{ x: 0.1, y: 0.2 }, { x: 0.5, y: 0.6 }] },
    });
    expect(goodDraw.ok).toBe(true);
    if (!goodDraw.ok) return;
    state = goodDraw.state;
    expect(state.strokes).toHaveLength(1);

    const drawerGuess = applyDrawGuessAction(
      state,
      drawerId,
      { type: "draw_guess_submit", text: state.currentWord.word.en },
      makeEnv(2_000_000)
    );
    expect(drawerGuess.ok).toBe(false);
  });

  it("keeps step unchanged on wrong guesses, advances to round_reveal on match, and finishes all rounds", () => {
    let state = createDrawGuess(SEATS, WORDS, makeEnv(10_000), 60);
    const drawer1 = currentDrawerId(state);
    const guesser1 = SEATS.find((s) => s.userId !== drawer1)!.userId;

    const wrong = applyDrawGuessAction(
      state,
      guesser1,
      { type: "draw_guess_submit", text: "definitely-wrong" },
      makeEnv(11_000)
    );
    expect(wrong.ok).toBe(true);
    if (!wrong.ok) return;
    expect(wrong.state.step).toBe(state.step);
    expect(wrong.state.phase).toBe("drawing");
    expect(wrong.state.guesses).toHaveLength(1);
    state = wrong.state;

    const right = applyDrawGuessAction(
      state,
      guesser1,
      { type: "draw_guess_submit", text: state.currentWord.word.de },
      makeEnv(12_000)
    );
    expect(right.ok).toBe(true);
    if (!right.ok) return;
    state = right.state;
    expect(state.phase).toBe("round_reveal");
    expect(state.teamScore).toBe(1);
    expect(state.solvedBy?.userId).toBe(guesser1);
    expect(state.history).toHaveLength(1);
    expect(state.history[0]?.solved).toBe(true);

    // Advance through remaining rounds via timeout/advance
    state = advanceDrawGuess(state, makeEnv(20_000));
    expect(state.phase).toBe("drawing");
    expect(state.round).toBe(2);
    expect(state.strokes).toEqual([]);

    // Timeout round 2
    state = advanceDrawGuess(state, makeEnv(80_000));
    expect(state.phase).toBe("round_reveal");
    expect(state.history[1]?.solved).toBe(false);

    // Let the remaining rounds time out.
    for (let now = 88_000; state.phase !== "game_over" && now < 2_000_000; now += 60_000) {
      state = advanceDrawGuess(state, makeEnv(now));
    }
    expect(state.phase).toBe("game_over");
    expect(state.teamScore).toBe(1);
    expect(state.history).toHaveLength(6);
  });

  it("lets small groups draw twice and gives every seat of a full table a turn", () => {
    const state = createDrawGuess(SEATS.slice(0, 2), WORDS, makeEnv(), 45);
    expect(state.totalRounds).toBe(4);
    expect(createDrawGuess(SEATS, WORDS, makeEnv(), 45).totalRounds).toBe(6);
    const full = Array.from({ length: 15 }, (_, i) => ({ userId: `p${i}`, name: `P${i}`, seat: i + 1 }));
    expect(createDrawGuess(full, WORDS, makeEnv(), 45).drawerOrder).toHaveLength(15);
  });
});
