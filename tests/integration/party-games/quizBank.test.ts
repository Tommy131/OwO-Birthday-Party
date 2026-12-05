import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestParty, type TestParty } from "../support/testApp.js";

const draft = {
  baseLocale: "en",
  multiple: true,
  question: { en: "Which are cakes?" },
  options: [{ en: "Sponge", de: "Biskuit" }, { en: "Brick" }, { en: "Cheesecake" }],
  correctIndexes: [2, 0],
  funFact: {},
};

describe("host quiz questions", () => {
  let party: TestParty;

  beforeEach(async () => {
    party = await createTestParty({ guests: 1 });
  });

  afterEach(async () => {
    await party.close();
  });

  it("is closed to guests", async () => {
    const guest = party.guests[0]!;
    expect((await party.call(guest, "GET", "/api/quiz/questions")).statusCode).toBe(403);
    expect((await party.call(guest, "POST", "/api/quiz/questions", draft)).statusCode).toBe(403);
  });

  it("adds, changes and deletes questions", async () => {
    const created = await party.call(party.host, "POST", "/api/quiz/questions", draft);
    const [saved] = created.json().data.questions;
    expect(saved.correctIndexes).toEqual([0, 2]);

    const url = `/api/quiz/questions/${saved.id}`;
    const single = { ...draft, multiple: false };
    const rejected = await party.call(party.host, "PUT", url, single);
    expect(rejected.json().error.messageKey).toBe("quiz.error.singleOneCorrect");
    const updated = await party.call(party.host, "PUT", url, { ...single, correctIndexes: [1] });
    expect(updated.json().data.questions[0].correctIndexes).toEqual([1]);

    expect((await party.call(party.host, "DELETE", url)).json().data.questions).toEqual([]);
    expect((await party.call(party.host, "DELETE", url)).statusCode).toBe(404);
  });

  it("imports all entries or none", async () => {
    const response = await party.call(party.host, "POST", "/api/quiz/questions/import", {
      schemaVersion: 1,
      questions: [draft, { ...draft, correctIndexes: [9] }],
    });
    expect(response.statusCode).toBe(400);
    const list = await party.call(party.host, "GET", "/api/quiz/questions");
    expect(list.json().data.questions).toEqual([]);
  });

  it("adds nothing when the same request is sent again", async () => {
    const file = { schemaVersion: 1, questions: [draft, draft] };
    await party.call(party.host, "POST", "/api/quiz/questions/import", file);
    const again = await party.call(party.host, "POST", "/api/quiz/questions/import", file);
    expect(again.json().data.questions).toHaveLength(1);
  });

  it("refuses unknown fields and unversioned files, and skips unreadable rows", async () => {
    const url = "/api/quiz/questions";
    const extra = await party.call(party.host, "POST", url, { ...draft, correctIndex: 1 });
    expect(extra.statusCode).toBe(400);
    const unversioned = await party.call(party.host, "POST", `${url}/import`, {
      questions: [draft],
    });
    expect(unversioned.statusCode).toBe(400);
    party.built.db
      .prepare("INSERT INTO quiz_questions VALUES ('broken', 1, '{', '2026-01-01T00:00:00Z')")
      .run();
    const list = await party.call(party.host, "GET", url);
    expect(list.json().data.questions).toEqual([]);
  });

  it("asks the host's questions and scores only the exact set", async () => {
    await party.call(party.host, "POST", "/api/quiz/questions", draft);
    const guest = party.guests[0]!;
    const code = await party.openRoom([guest]);
    const base = `/api/rooms/${code}/game`;
    await party.call(party.host, "POST", `${base}/lobby`, { kind: "trivia" });
    await party.call(guest, "POST", `${base}/seat`, {});
    await party.call(party.host, "POST", `${base}/seat`, {});
    const started = await party.call(party.host, "POST", `${base}/start`, {});
    const play = started.json().data.game.play;
    expect(play.questionCount).toBe(1);
    expect(play.question.multiple).toBe(true);
    // Untranslated languages show the base language.
    expect(play.question.options.de).toEqual(["Biskuit", "Brick", "Cheesecake"]);
    expect(JSON.stringify(play)).not.toContain("correctIndexes");

    const { seq } = started.json().data.game;
    const answer = (optionIndexes: number[]) => ({
      seq,
      action: { type: "trivia_answer", optionIndexes },
    });
    await party.call(guest, "POST", `${base}/actions`, answer([0]));
    const done = await party.call(party.host, "POST", `${base}/actions`, answer([2, 0]));
    const after = done.json().data.game.play;
    expect(after.reveal.correctIndexes).toEqual([0, 2]);
    expect(after.reveal.optionCounts).toEqual([2, 0, 1]);
    const scores = Object.fromEntries(
      after.leaderboard.map((entry: { userId: string; score: number }) => [entry.userId, entry.score])
    );
    expect(scores).toEqual({ [party.host.userId]: 10, [guest.userId]: 0 });
  });
});
