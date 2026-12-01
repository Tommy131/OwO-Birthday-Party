import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MAX_AVATAR_BYTES } from "../../../server/features/auth/interface/avatarRoutes.js";
import { publicAvatarUrl, upstreamAvatarUrl } from "../../../server/features/auth/domain/avatar.js";
import { createTestParty, type TestParty } from "../support/testApp.js";

const ISSUER = "https://sso.test";
const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

describe("avatar address mapping", () => {
  it("rewrites the public asset path to the one the SSO actually serves", () => {
    expect(upstreamAvatarUrl(`${ISSUER}/assets/avatars/${ID}`, ISSUER)).toBe(
      `${ISSUER}/bff/assets/avatars/${ID}`
    );
    expect(upstreamAvatarUrl(`${ISSUER}/bff/assets/avatars/${ID.toUpperCase()}`, ISSUER)).toBe(
      `${ISSUER}/bff/assets/avatars/${ID}`
    );
  });

  it.each([
    "https://evil.example/assets/avatars/" + ID,
    `${ISSUER}/assets/avatars/not-a-uuid`,
    `${ISSUER}/api/secret`,
    `${ISSUER}/assets/avatars/${ID}/extra`,
  ])("never fetches %s", (raw) => {
    expect(upstreamAvatarUrl(raw, ISSUER)).toBeNull();
  });

  it("serves SSO pictures through this app and other pictures as they are", () => {
    expect(publicAvatarUrl("u1", `${ISSUER}/assets/avatars/${ID}`, "v1", ISSUER)).toBe(
      "/api/avatars/u1?v=v1"
    );
    expect(publicAvatarUrl("u1", "https://cdn.example/a.png", "v1", ISSUER)).toBe(
      "https://cdn.example/a.png"
    );
    expect(publicAvatarUrl("u1", null, "v1", ISSUER)).toBeNull();
  });
});

describe("GET /api/avatars/:userId", () => {
  let party: TestParty;
  let calls: string[];
  let reply: () => Response;

  beforeEach(async () => {
    calls = [];
    reply = () => new Response(PNG, { status: 200, headers: { "content-type": "image/png" } });
    party = await createTestParty({
      guests: 1,
      config: { oidcIssuerUrl: `${ISSUER}/tenants/master` },
      deps: {
        avatarFetch: async (url) => {
          calls.push(url);
          return reply();
        },
      },
    });
  });

  afterEach(async () => {
    await party.close();
  });

  const setAvatar = (userId: string, url: string | null) =>
    party.built.db.prepare("UPDATE users SET avatar_url = ? WHERE id = ?").run(url, userId);
  const get = (userId: string) =>
    party.call(party.guests[0]!, "GET", `/api/avatars/${userId}`);

  it("relays the picture from the address the SSO really serves", async () => {
    const guest = party.guests[0]!;
    setAvatar(guest.userId, `${ISSUER}/assets/avatars/${ID}`);
    const res = await get(guest.userId);
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toBe("image/png");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.rawPayload.equals(PNG)).toBe(true);
    expect(calls).toEqual([`${ISSUER}/bff/assets/avatars/${ID}`]);
  });

  it("needs a signed-in user", async () => {
    setAvatar(party.guests[0]!.userId, `${ISSUER}/assets/avatars/${ID}`);
    const res = await party.built.fastify.inject({
      method: "GET",
      url: `/api/avatars/${party.guests[0]!.userId}`,
    });
    expect(res.statusCode).toBe(401);
  });

  it("does not fetch for users without an SSO-hosted picture", async () => {
    const guest = party.guests[0]!;
    expect((await get(guest.userId)).statusCode).toBe(404);
    setAvatar(guest.userId, "https://cdn.example/me.png");
    expect((await get(guest.userId)).statusCode).toBe(404);
    expect(calls).toEqual([]);
  });

  it("refuses anything that is not a small raster image", async () => {
    const guest = party.guests[0]!;
    setAvatar(guest.userId, `${ISSUER}/assets/avatars/${ID}`);
    reply = () => new Response("<svg/>", { headers: { "content-type": "image/svg+xml" } });
    expect((await get(guest.userId)).statusCode).toBe(404);
    reply = () => new Response("<html>", { headers: { "content-type": "text/html" } });
    expect((await get(guest.userId)).statusCode).toBe(404);
    reply = () =>
      new Response(Buffer.alloc(MAX_AVATAR_BYTES + 1), { headers: { "content-type": "image/png" } });
    expect((await get(guest.userId)).statusCode).toBe(404);
    reply = () => new Response("nope", { status: 404 });
    expect((await get(guest.userId)).statusCode).toBe(404);
  });

  it("gives room members the proxied address", async () => {
    const guest = party.guests[0]!;
    setAvatar(guest.userId, `${ISSUER}/assets/avatars/${ID}`);
    const code = await party.openRoom();
    const res = await party.call(party.host, "GET", `/api/rooms/${code}`);
    const list = res.json().data.members as Array<{ userId: string; avatarUrl: string | null }>;
    const mine = list.find((m) => m.userId === guest.userId);
    expect(mine?.avatarUrl?.startsWith(`/api/avatars/${guest.userId}?v=`)).toBe(true);
  });
});
