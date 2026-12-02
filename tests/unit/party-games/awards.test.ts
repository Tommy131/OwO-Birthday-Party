import { describe, expect, it } from "vitest";
import {
  assignTitles,
  drawGuessAwards,
} from "../../../server/features/party-games/domain/awards.js";
import {
  advanceDrawGuess,
  applyDrawGuessAction,
  applyDrawGuessCanvasOp,
  createDrawGuess,
  currentDrawerId,
  type DrawGuessState,
} from "../../../server/features/party-games/domain/drawGuess.js";
import type { GameSeat } from "../../../src/domain/gameViews.js";
import en from "../../../locales/en.json";

const seats = (count: number): GameSeat[] =>
  Array.from({ length: count }, (_, i) => ({ userId: `u${i}`, name: `P${i}`, seat: i + 1 }));

const WORDS = [
  {
    id: "cat",
    category: { en: "Animal", "zh-CN": "动物", de: "Tier", id: "Hewan" },
    word: { en: "Cat", "zh-CN": "小猫", de: "Katze", id: "Kucing" },
  },
];

const env = (now: number) => ({ rng: () => 0.1, now });

describe("awards", () => {
  it("gives every player exactly one title, even when nothing happened", () => {
    const titles = assignTitles(seats(15), {});
    expect(titles).toHaveLength(15);
    for (const { title } of titles) {
      expect((en as Record<string, string>)[`games.awards.title.${title}`]).toBeTruthy();
      expect((en as Record<string, string>)[`games.awards.note.${title}`]).toBeTruthy();
    }
  });

  it("shares a title between a few leaders but not with the whole table", () => {
    const players = seats(4);
    const shared = assignTitles(players, { u0: { correct: 3 }, u1: { correct: 3 } });
    expect(shared.filter((t) => t.title === "mind_reader").map((t) => t.userId)).toEqual([
      "u0",
      "u1",
    ]);
    const everyone = assignTitles(
      players,
      Object.fromEntries(players.map((p) => [p.userId, { correct: 2 }]))
    );
    expect(everyone.some((t) => t.title === "mind_reader")).toBe(false);
  });

  it("names no headline winner for scores and votes that never happened", () => {
    const state = createDrawGuess(seats(3), WORDS, env(0), 60);
    expect(drawGuessAwards(state).headline).toEqual([]);
  });

  it("crowns the champion, the best guesser and the most voted drawing", () => {
    let state: DrawGuessState = createDrawGuess(seats(3), WORDS, env(0), 60);
    const solver = state.players.find((p) => p.userId !== currentDrawerId(state))!.userId;
    for (let now = 1_000; state.phase !== "gallery_vote"; now += 90_000) {
      if (state.phase === "drawing") {
        const drawn = applyDrawGuessCanvasOp(state, currentDrawerId(state), {
          op: "upsert_stroke",
          stroke: { id: "s", color: "#C2185B", width: 0.01, points: [{ x: 0.1, y: 0.1 }] },
        });
        if (drawn.ok) state = drawn.state;
        const guessed = applyDrawGuessAction(
          state,
          solver,
          { type: "draw_guess_submit", text: "cat" },
          env(now)
        );
        if (guessed.ok) state = guessed.state;
      }
      state = advanceDrawGuess(state, env(now));
    }
    const favourite = state.gallery.find((e) => e.artistUserId !== solver)!;
    const voted = applyDrawGuessAction(
      state,
      solver,
      { type: "gallery_vote", entryId: favourite.id },
      env(0)
    );
    if (!voted.ok) throw new Error(voted.reason);
    const awards = drawGuessAwards(advanceDrawGuess(voted.state, env(0)));

    const winner = (id: string) => awards.headline.find((h) => h.id === id)?.userIds;
    expect(winner("champion")).toEqual([solver]);
    expect(winner("guess_king")).toEqual([solver]);
    expect(winner("best_art")).toEqual([favourite.artistUserId]);
    expect(awards.bestEntryIds).toEqual([favourite.id]);
    expect(awards.titles.find((t) => t.userId === solver)!.title).toBe("mind_reader");
  });
});
