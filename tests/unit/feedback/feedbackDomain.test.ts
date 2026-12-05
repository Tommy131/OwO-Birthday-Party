import { describe, expect, it } from "vitest";
import { summarize, validateAnswers } from "../../../server/features/feedback/domain/feedback.js";
import { loadFeedbackQuestions } from "../../../server/features/feedback/infrastructure/questionLoader.js";

const questions = loadFeedbackQuestions();
const base = { overall: 5, favorite: "games", food: "great", again: "definitely" };

/** The complete answer sheet with one question left out. */
const without = (id: string) =>
  Object.fromEntries(Object.entries(base).filter(([key]) => key !== id));

describe("feedback validation", () => {
  it("accepts a complete sheet and trims text", () => {
    const res = validateAnswers({ ...base, comment: "  great night  " }, questions, "dinner");
    expect(res).toEqual({ ok: true, answers: { ...base, comment: "great night" } });
  });

  it("requires the required questions", () => {
    const rest = without("overall");
    expect(validateAnswers(rest, questions, "dinner").ok).toBe(false);
  });

  it("rejects unknown questions, bad options and out-of-range ratings", () => {
    expect(validateAnswers({ ...base, extra: 1 }, questions, "dinner").ok).toBe(false);
    expect(validateAnswers({ ...base, favorite: "nope" }, questions, "dinner").ok).toBe(false);
    expect(validateAnswers({ ...base, overall: 6 }, questions, "dinner").ok).toBe(false);
    expect(validateAnswers({ ...base, improve: ["food", "nope"] }, questions, "dinner").ok).toBe(
      false
    );
  });

  it("does not ask the food questions of games-only guests", () => {
    const gamesOnly = without("food");
    expect(validateAnswers(gamesOnly, questions, "games_only").ok).toBe(true);
    expect(validateAnswers(base, questions, "games_only").ok).toBe(false);
  });
});

describe("feedback summary", () => {
  it("averages ratings and counts options", () => {
    const sum = summarize(questions, [
      { overall: 5, favorite: "games", improve: ["food", "venue"] },
      { overall: 4, favorite: "games", improve: ["food"] },
      { overall: 3, favorite: "dinner" },
    ]);
    expect(sum.overall?.average).toBe(4);
    expect(sum.overall?.distribution).toEqual([0, 0, 1, 1, 1]);
    expect(sum.favorite?.options?.games).toBe(2);
    expect(sum.improve?.options).toMatchObject({ food: 2, venue: 1, sound: 0 });
  });
});
