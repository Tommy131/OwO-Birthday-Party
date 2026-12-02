import { describe, expect, it } from "vitest";
import {
  advanceDrawGuess,
  DRAW_GUESS_CHOOSE_MS,
  applyDrawGuessAction,
  applyDrawGuessCanvasOp,
  createDrawGuess,
  currentDrawerId,
  isCorrectGuess,
  normalizeGuessText,
  type DrawGuessState,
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

/** A fresh match with the first word picked, i.e. the drawer is at work. */
function drawing(now = 1_000_000, seats: GameSeat[] = SEATS): DrawGuessState {
  return advanceDrawGuess(createDrawGuess(seats, WORDS, makeEnv(now), 60), makeEnv(now));
}

const guess = (state: DrawGuessState, userId: string, text: string, now: number) => {
  const res = applyDrawGuessAction(
    state,
    userId,
    { type: "draw_guess_submit", text },
    makeEnv(now)
  );
  if (!res.ok) throw new Error(res.reason);
  return res.state;
};

const guessersOf = (state: DrawGuessState) =>
  SEATS.map((s) => s.userId).filter((id) => id !== currentDrawerId(state));

const STROKE = {
  op: "upsert_stroke" as const,
  stroke: { id: "s1", color: "#C2185B", width: 0.01, points: [{ x: 0.1, y: 0.2 }] },
};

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
    const state = drawing();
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
    let state = drawing();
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

  it("offers the drawer three words and nobody else, then picks for a slow drawer", () => {
    const state = createDrawGuess(SEATS, WORDS, makeEnv(10_000), 60);
    const drawerId = currentDrawerId(state);
    expect(state.phase).toBe("choosing");
    const mine = projectDrawGuess(state, { userId: drawerId, godView: false });
    expect(mine.wordChoices).toHaveLength(3);
    const other = projectDrawGuess(state, { userId: guessersOf(state)[0]!, godView: false });
    expect(other.wordChoices).toBeNull();
    expect(other.secretWord).toBeNull();
    expect(other.category).toBeNull();

    const picked = applyDrawGuessAction(
      state,
      drawerId,
      { type: "draw_guess_choose", index: 2 },
      makeEnv(11_000)
    );
    expect(picked.ok && picked.state.currentWord.id).toBe(state.choices[2]!.id);

    const timedOut = advanceDrawGuess(state, makeEnv(10_000 + DRAW_GUESS_CHOOSE_MS));
    expect(timedOut.phase).toBe("drawing");
    expect(timedOut.currentWord.id).toBe(state.choices[0]!.id);
  });

  it("lets everybody solve, pays faster guesses more and the drawer by how many got it", () => {
    let state = drawing(0);
    const [first, second] = guessersOf(state);
    const drawerId = currentDrawerId(state);
    const word = state.currentWord.word.de;

    state = guess(state, first!, "definitely-wrong", 1_000);
    expect(state.step).toBe(2);
    state = guess(state, first!, word, 6_000);
    expect(state.phase).toBe("drawing");
    expect(state.scores[first!]).toBe(95);

    // The solved word stays secret for everybody still guessing.
    const hidden = projectDrawGuess(state, { userId: second!, godView: false });
    expect(hidden.secretWord).toBeNull();
    expect(hidden.guesses.find((g) => g.correct)!.text).toBeNull();
    const own = projectDrawGuess(state, { userId: first!, godView: false });
    expect(own.canGuess).toBe(false);
    expect(own.secretWord).toEqual(state.currentWord.word);
    const again = applyDrawGuessAction(
      state,
      first!,
      { type: "draw_guess_submit", text: word },
      makeEnv(7_000)
    );
    expect(again.ok).toBe(false);

    state = guess(state, second!, word, 30_000);
    expect(state.phase).toBe("round_reveal");
    expect(state.scores[second!]).toBe(75);
    expect(state.scores[drawerId]).toBe(85);
    expect(state.stats[first!]).toMatchObject({ correct: 1, first: 1, wrong: 1 });
    expect(state.history[0]!.solvers.map((s) => s.userId)).toEqual([first, second]);
  });

  it("tells only the author that a guess was close", () => {
    let state = drawing(0);
    const [first, second] = guessersOf(state);
    state = guess(state, first!, `${state.currentWord.word.en}x`, 1_000);
    expect(projectDrawGuess(state, { userId: first!, godView: false }).guesses[0]!.close).toBe(true);
    expect(projectDrawGuess(state, { userId: second!, godView: false }).guesses).toEqual([]);
  });

  it("accepts German articles and spelled-out umlauts", () => {
    expect(isCorrectGuess("die Katze", WORDS[2]!)).toBe(true);
    expect(isCorrectGuess("Kopfhoerer", WORDS[1]!)).toBe(true);
    expect(isCorrectGuess("生日 蛋糕", WORDS[0]!)).toBe(true);
  });

  it("ends with a vote on the drawings in which nobody picks their own", () => {
    let state = drawing(0);
    for (let now = 1_000; state.phase !== "gallery_vote"; now += 90_000) {
      if (state.phase === "drawing") {
        const res = applyDrawGuessCanvasOp(state, currentDrawerId(state), STROKE);
        if (res.ok) state = res.state;
      }
      state = advanceDrawGuess(state, makeEnv(now));
    }
    expect(state.gallery).toHaveLength(6);

    const during = projectDrawGuess(state, { userId: "u1", godView: false }).gallery!;
    expect(during.entries.every((e) => e.artistName === null && e.votes === null)).toBe(true);

    for (const voter of ["u1", "u2", "u3"]) {
      const own = state.gallery.find((e) => e.artistUserId === voter)!;
      const self = applyDrawGuessAction(
        state,
        voter,
        { type: "gallery_vote", entryId: own.id },
        makeEnv()
      );
      expect(self.ok).toBe(false);
      const other = state.gallery.find((e) => e.artistUserId !== voter)!;
      const res = applyDrawGuessAction(
        state,
        voter,
        { type: "gallery_vote", entryId: other.id },
        makeEnv()
      );
      if (!res.ok) throw new Error(res.reason);
      state = res.state;
    }
    expect(state.phase).toBe("game_over");
    const after = projectDrawGuess(state, { userId: "u1", godView: false }).gallery!;
    expect(after.entries.reduce((sum, e) => sum + e.votes!, 0)).toBe(3);
  });

  it("skips the vote when nothing was drawn", () => {
    let state = drawing(0);
    for (let now = 1_000; state.phase !== "game_over" && now < 2_000_000; now += 90_000) {
      expect(state.phase).not.toBe("gallery_vote");
      state = advanceDrawGuess(state, makeEnv(now));
    }
    expect(state.phase).toBe("game_over");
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
