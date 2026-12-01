import { afterEach, beforeEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { createTestParty, type TestParty, type TestUser } from "../support/testApp.js";

describe("Current party room, membership and presence", () => {
  let party: TestParty;

  beforeEach(async () => {
    party = await createTestParty({ guests: 2 });
  });

  afterEach(async () => {
    await party.close();
  });

  const current = async (user: TestUser, preferred = "") =>
    (await party.call(user, "GET", `/api/rooms/current?preferred=${preferred}`)).json().data as {
      suggested: { code: string } | null;
      openRooms: Array<{ code: string }>;
    };

  it("suggests the only open room, the remembered one, or asks to choose", async () => {
    const guest = party.guests[0]!;
    expect((await current(guest)).suggested).toBeNull();
    const first = await party.openRoom([], "First");
    expect((await current(guest)).suggested?.code).toBe(first);
    const second = await party.openRoom([], "Second");
    expect((await current(guest)).suggested).toBeNull();
    expect((await current(guest)).openRooms).toHaveLength(2);
    expect((await current(guest, first.toLowerCase())).suggested?.code).toBe(first);
    await party.call(party.host, "POST", `/api/rooms/${first}/close`);
    expect((await current(guest, first)).suggested?.code).toBe(second);
  });

  it("requires an explicit join before reading or changing a room", async () => {
    const code = await party.openRoom([]);
    const guest = party.guests[0]!;
    for (const path of ["", "/photos", "/danmu", "/game"]) {
      const res = await party.call(guest, "GET", `/api/rooms/${code}${path}`);
      expect(res.statusCode).toBe(403);
      expect(res.json().error.messageKey).toBe("rooms.notMember");
    }
    await party.call(guest, "POST", `/api/rooms/${code}/join`);
    expect((await party.call(guest, "GET", `/api/rooms/${code}/photos`)).statusCode).toBe(200);
  });

  it("closes rooms and removes members on host request only", async () => {
    const [guest, other] = party.guests as [TestUser, TestUser];
    const code = await party.openRoom();
    expect((await party.call(guest, "POST", `/api/rooms/${code}/close`)).statusCode).toBe(403);
    expect(
      (await party.call(guest, "DELETE", `/api/rooms/${code}/members/${other.userId}`)).statusCode
    ).toBe(403);

    await party.call(party.host, "DELETE", `/api/rooms/${code}/members/${other.userId}`);
    const rejoin = await party.call(other, "POST", `/api/rooms/${code}/join`);
    expect(rejoin.json().error.messageKey).toBe("rooms.removed");
    expect((await current(other)).suggested).toBeNull();

    await party.call(party.host, "POST", `/api/rooms/${code}/close`);
    const write = await party.call(guest, "POST", `/api/rooms/${code}/danmu`, { text: "late" });
    expect(write.statusCode).toBe(409);
    expect((await party.call(guest, "GET", `/api/rooms/${code}/photos/export`)).statusCode).toBe(
      200
    );
  });

  it("shares one cake countdown that only the host sets", async () => {
    const url = "/api/countdown";
    const guest = party.guests[0]!;
    expect((await party.call(guest, "GET", url)).json().data).toEqual({ cakeTimeUtc: null });
    expect((await party.call(guest, "PUT", url, { cakeTimeUtc: null })).statusCode).toBe(403);
    const set = await party.call(party.host, "PUT", url, {
      cakeTimeUtc: "2026-12-05T21:00:00+01:00",
    });
    expect(set.json().data).toEqual({ cakeTimeUtc: "2026-12-05T20:00:00.000Z" });
    expect((await party.call(guest, "GET", url)).json().data.cakeTimeUtc).toBe(
      "2026-12-05T20:00:00.000Z"
    );
    expect((await party.built.fastify.inject({ method: "GET", url })).statusCode).toBe(401);
  });

  it("reports who is online and rejects foreign origins", async () => {
    const [guest] = party.guests as [TestUser];
    const code = await party.openRoom();
    const address = await party.built.fastify.listen({ port: 0, host: "127.0.0.1" });
    const wsUrl = `${address.replace("http", "ws")}/ws?room=${code}`;
    const seen: string[][] = [];
    const connect = (user: TestUser, origin?: string) =>
      new Promise<WebSocket>((resolve, reject) => {
        const ws = new WebSocket(wsUrl, {
          headers: { cookie: user.cookie },
          ...(origin ? { origin } : {}),
        });
        ws.on("message", (raw) => {
          const frame = JSON.parse(String(raw)) as { type: string; payload: { online: string[] } };
          if (user === party.host && frame.type === "room.presence") {
            seen.push(frame.payload.online);
          }
        });
        ws.once("open", () => resolve(ws));
        ws.once("error", reject);
      });

    await expect(connect(guest, "https://evil.example")).rejects.toThrow("403");
    const hostSocket = await connect(party.host, address);
    const guestSocket = await connect(guest);
    await new Promise((r) => setTimeout(r, 60));
    expect(seen.at(-1)?.sort()).toEqual([party.host.userId, guest.userId].sort());
    guestSocket.close();
    await new Promise((r) => setTimeout(r, 60));
    expect(seen.at(-1)).toEqual([party.host.userId]);
    hostSocket.close();
  });
});
