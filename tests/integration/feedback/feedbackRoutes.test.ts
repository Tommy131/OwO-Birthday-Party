import { afterEach, describe, expect, it } from "vitest";
import { createTestParty, type TestParty } from "../support/testApp.js";

const answers = { overall: 5, favorite: "games", food: "great", again: "definitely" };

describe("party feedback", () => {
  let party: TestParty;
  afterEach(async () => {
    await party.close();
  });

  async function inviteAndConfirm(
    guest: { cookie: string },
    participation: "dinner" | "games_only" = "dinner"
  ) {
    const created = await party.built.fastify.inject({
      method: "POST",
      url: "/api/invitations",
      headers: { cookie: party.host.cookie },
      payload: {
        eventTitle: { de: "P", en: "P", "zh-CN": "P", id: "P" },
        eventTimeUtc: "2026-12-05T17:00:00.000Z",
        location: "Somewhere 1",
        locationCity: "Munich",
      },
    });
    const code = created.json().data.invitation.code as string;
    await party.built.fastify.inject({
      method: "POST",
      url: `/api/invitations/${code}/rsvp`,
      headers: { cookie: guest.cookie },
      payload: { status: "attending", participation, preferredLocale: "en" },
    });
    return code;
  }

  it("is closed until the host opens it, and only for confirmed guests", async () => {
    party = await createTestParty({ guests: 2 });
    const [guest, stranger] = party.guests as [typeof party.host, typeof party.host];
    await inviteAndConfirm(guest);

    const closed = await party.call(guest, "PUT", "/api/feedback", { answers });
    expect(closed.statusCode).toBe(403);
    expect(closed.json().error.messageKey).toBe("feedback.closed");

    expect((await party.call(guest, "PUT", "/api/feedback/open", { open: true })).statusCode).toBe(
      403
    );
    await party.call(party.host, "PUT", "/api/feedback/open", { open: true });

    expect((await party.call(guest, "PUT", "/api/feedback", { answers })).statusCode).toBe(200);
    const notComing = await party.call(stranger, "PUT", "/api/feedback", { answers });
    expect(notComing.json().error.messageKey).toBe("feedback.notAttending");
  });

  it("validates answers and keeps one sheet per guest", async () => {
    party = await createTestParty({ guests: 1 });
    const guest = party.guests[0]!;
    await inviteAndConfirm(guest);
    await party.call(party.host, "PUT", "/api/feedback/open", { open: true });

    const bad = await party.call(guest, "PUT", "/api/feedback", {
      answers: { ...answers, favorite: "nope" },
    });
    expect(bad.statusCode).toBe(400);

    await party.call(guest, "PUT", "/api/feedback", { answers });
    await party.call(guest, "PUT", "/api/feedback", { answers: { ...answers, overall: 3 } });
    const summary = await party.call(party.host, "GET", "/api/feedback/summary");
    expect(summary.json().data.total).toBe(1);
    expect(summary.json().data.summary.overall.average).toBe(3);
  });

  it("hides the name of anonymous guests from the host, and the summary from guests", async () => {
    party = await createTestParty({ guests: 2 });
    const [named, hidden] = party.guests as [typeof party.host, typeof party.host];
    await inviteAndConfirm(named);
    await inviteAndConfirm(hidden, "games_only");
    await party.call(party.host, "PUT", "/api/feedback/open", { open: true });
    await party.call(named, "PUT", "/api/feedback", { answers });
    const gamesOnly = Object.fromEntries(Object.entries(answers).filter(([key]) => key !== "food"));
    await party.call(hidden, "PUT", "/api/feedback", { answers: gamesOnly, anonymous: true });

    const res = await party.call(party.host, "GET", "/api/feedback/summary");
    const data = res.json().data as {
      responses: Array<{ name: string | null; participation: string }>;
    };
    expect(data.responses).toHaveLength(2);
    expect(data.responses.filter((r) => r.name === null)).toHaveLength(1);
    expect(JSON.stringify(res.json())).not.toContain("Friend 2");

    expect((await party.call(named, "GET", "/api/feedback/summary")).statusCode).toBe(403);
    // Games-only guests are not asked about the food.
    const form = await party.call(hidden, "GET", "/api/feedback");
    expect(
      (form.json().data.questions as Array<{ id: string }>).some((q) => q.id === "food")
    ).toBe(false);
  });
});
