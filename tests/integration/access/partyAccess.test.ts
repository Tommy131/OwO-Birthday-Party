import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestParty, type TestParty } from "../support/testApp.js";

describe("Party hours and the living-room screen", () => {
  let party: TestParty;
  let code: string;

  beforeEach(async () => {
    party = await createTestParty({ guests: 3 });
    code = await party.openRoom(party.guests);
  });

  afterEach(async () => {
    await party.close();
  });

  const schedule = (eventTimeUtc: string) =>
    party.call(party.host, "POST", "/api/invitations", {
      eventTitle: { en: "T", "zh-CN": "T", de: "T", id: "T" },
      eventTimeUtc,
      location: "x",
      locationCity: "Ingolstadt",
    });
  const wall = (user: TestParty["host"]) => party.call(user, "GET", `/api/rooms/${code}/photos`);
  const games = (user: TestParty["host"], query = "") =>
    party.call(user, "GET", `/api/rooms/${code}/game${query}`);
  const access = async (user: TestParty["host"]) =>
    (await party.call(user, "GET", "/api/access")).json().data;

  it("limits nothing while no party is scheduled", async () => {
    expect((await wall(party.guests[0]!)).statusCode).toBe(200);
    expect((await games(party.guests[0]!)).statusCode).toBe(200);
    expect(await access(party.guests[0]!)).toMatchObject({ configured: false, partyOpen: true });
  });

  it("keeps the photo wall and the games shut for guests until the party day", async () => {
    await schedule(new Date(Date.now() + 3 * 86_400_000).toISOString());
    const guest = party.guests[0]!;

    for (const res of [await wall(guest), await games(guest)]) {
      expect(res.statusCode).toBe(403);
      expect(res.json().error.messageKey).toBe("access.partyClosed");
    }
    expect(
      (await party.call(guest, "POST", `/api/rooms/${code}/photos`, { imageBase64: "x".repeat(20) }))
        .statusCode
    ).toBe(403);
    expect((await party.call(guest, "POST", `/api/rooms/${code}/game/seat`)).statusCode).toBe(403);

    const summary = await access(guest);
    expect(summary).toMatchObject({ configured: true, open: false, partyOpen: false });
    expect(Date.parse(summary.opensAt)).toBeGreaterThan(Date.now());

    // The host is never locked out.
    expect((await wall(party.host)).statusCode).toBe(200);
    expect((await games(party.host)).statusCode).toBe(200);
    expect((await access(party.host)).partyOpen).toBe(true);
  });

  it("opens both on the party day", async () => {
    await schedule(new Date().toISOString());
    const guest = party.guests[0]!;
    expect((await wall(guest)).statusCode).toBe(200);
    expect((await games(guest)).statusCode).toBe(200);
    expect(await access(guest)).toMatchObject({ open: true, partyOpen: true });
  });

  it("closes again once the party is over", async () => {
    await schedule(new Date(Date.now() - 3 * 86_400_000).toISOString());
    const guest = party.guests[0]!;
    expect((await wall(guest)).statusCode).toBe(403);
    expect(await access(guest)).toMatchObject({ open: false, opensAt: null });
  });

  it("gives the shared screen only to hosts and the guests they name", async () => {
    await schedule(new Date().toISOString());
    const [named, other] = party.guests;

    // Open hours do not open the screen.
    expect((await games(other!, "?audience=1")).statusCode).toBe(403);
    expect((await games(other!, "?audience=1")).json().error.messageKey).toBe("access.tvForbidden");
    expect((await games(party.host, "?audience=1")).statusCode).toBe(200);
    expect(await access(other!)).toMatchObject({ canUseTv: false });

    expect((await party.call(other!, "PUT", "/api/access/tv-users", { userIds: [] })).statusCode).toBe(403);
    const listed = (await party.call(party.host, "GET", "/api/access/tv-users")).json().data.users;
    expect(listed.map((u: { id: string }) => u.id).sort()).toEqual(
      party.guests.map((g) => g.userId).sort()
    );
    const saved = await party.call(party.host, "PUT", "/api/access/tv-users", {
      userIds: [named!.userId, "not-a-user", party.host.userId],
    });
    expect(saved.json().data.users.filter((u: { allowed: boolean }) => u.allowed)).toHaveLength(1);

    expect((await games(named!, "?audience=1")).statusCode).toBe(200);
    expect(await access(named!)).toMatchObject({ canUseTv: true });
    expect((await games(other!, "?audience=1")).statusCode).toBe(403);
  });

  it("lets the screen's operators feed it with photos outside the party hours", async () => {
    await schedule(new Date(Date.now() + 3 * 86_400_000).toISOString());
    const named = party.guests[0]!;
    expect((await wall(named)).statusCode).toBe(403);
    await party.call(party.host, "PUT", "/api/access/tv-users", { userIds: [named.userId] });
    expect((await wall(named)).statusCode).toBe(200);
    expect((await games(named, "?audience=1")).statusCode).toBe(200);
    // …but the games themselves stay shut.
    expect((await games(named)).statusCode).toBe(403);
  });
});
