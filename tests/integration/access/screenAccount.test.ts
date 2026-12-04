import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestParty, type TestParty, type TestUser } from "../support/testApp.js";

describe("The television's account", () => {
  let party: TestParty;
  let code: string;
  let tv: TestUser;

  beforeEach(async () => {
    party = await createTestParty({ guests: 4 });
    code = await party.openRoom();
    tv = party.addUser("Living room TV");
    const named = await party.call(party.host, "PUT", "/api/screen/account", { userId: tv.userId });
    expect(named.statusCode).toBe(200);
  });

  afterEach(async () => {
    await party.close();
  });

  const game = () => `/api/rooms/${code}/game`;

  it("is named by the host only, and never a host", async () => {
    const [guest] = party.guests;
    expect((await party.call(guest!, "GET", "/api/screen/account")).statusCode).toBe(403);
    expect(
      (await party.call(guest!, "PUT", "/api/screen/account", { userId: guest!.userId })).statusCode
    ).toBe(403);
    expect(
      (await party.call(party.host, "PUT", "/api/screen/account", { userId: party.host.userId }))
        .statusCode
    ).toBe(404);
    expect((await party.call(tv, "GET", "/api/access")).json().data).toMatchObject({
      isScreen: true,
      canUseTv: true,
    });
    expect((await party.call(guest!, "GET", "/api/access")).json().data.isScreen).toBe(false);
  });

  it("watches without being one of the people", async () => {
    const joined = await party.call(tv, "POST", `/api/rooms/${code}/join`);
    expect(joined.statusCode).toBe(200);
    const names = joined.json().data.members.map((m: { userId: string }) => m.userId);
    expect(names).not.toContain(tv.userId);

    await party.call(party.host, "POST", `${game()}/lobby`, { kind: "undercover" });
    expect((await party.call(tv, "POST", `${game()}/seat`)).statusCode).toBe(403);
    expect((await party.call(tv, "GET", game())).statusCode).toBe(403);
    expect((await party.call(tv, "GET", `${game()}?audience=1`)).statusCode).toBe(200);
    expect((await party.call(tv, "GET", `/api/rooms/${code}/danmu`)).statusCode).toBe(200);
    expect(
      (await party.call(tv, "POST", `/api/rooms/${code}/danmu`, { text: "hi", locale: "en" }))
        .statusCode
    ).toBe(403);
  });

  it("counts as speaking only while it reports that it reads aloud", async () => {
    const snapshot = async () =>
      (await party.call(party.guests[0]!, "GET", "/api/screen")).json().data;
    expect(await snapshot()).toMatchObject({
      online: false,
      speaking: false,
      state: { locale: "en", mode: "auto" },
    });

    expect(
      (await party.call(party.guests[0]!, "POST", "/api/screen/heartbeat", { reading: true }))
        .statusCode
    ).toBe(403);
    await party.call(tv, "POST", "/api/screen/heartbeat", { reading: true });
    expect(await snapshot()).toMatchObject({ online: true, speaking: true });

    // The host switching announcements off unmutes the phones.
    await party.call(party.host, "PATCH", "/api/screen/state", { narration: false });
    expect(await snapshot()).toMatchObject({ online: true, speaking: false });
  });

  it("is steered by the host only", async () => {
    expect(
      (await party.call(party.guests[0]!, "PATCH", "/api/screen/state", { mode: "photos" }))
        .statusCode
    ).toBe(403);
    const res = await party.call(party.host, "PATCH", "/api/screen/state", {
      mode: "photos",
      nextSlide: true,
    });
    expect(res.json().data.state).toMatchObject({ mode: "photos", slideSeq: 1, danmu: true });
    expect(
      (await party.call(party.host, "PATCH", "/api/screen/state", { volume: 3 })).statusCode
    ).toBe(400);
  });
});
