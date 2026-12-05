import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestParty, type TestParty } from "../support/testApp.js";

// A 1×1 PNG: enough for the server's magic-byte check.
const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const GIF = `data:image/gif;base64,${Buffer.from("GIF89a\x01\x00\x01\x00\x00\x00\x00;", "latin1").toString("base64")}`;

describe("guest Wi-Fi picture", () => {
  let party: TestParty;
  beforeEach(async () => {
    party = await createTestParty({ guests: 1 });
  });
  afterEach(async () => {
    await party.close();
  });

  const wifiDir = () => path.join(party.built.config.mediaUploadDir, "guest-wifi");

  it("is replaced by the host only, and the old picture is deleted", async () => {
    const guest = party.guests[0]!;
    expect((await party.call(guest, "GET", "/api/guest-wifi")).json().data).toEqual({
      imageUrl: null,
    });
    expect(
      (await party.call(guest, "PUT", "/api/guest-wifi", { imageBase64: PNG })).statusCode
    ).toBe(403);

    const first = (await party.call(party.host, "PUT", "/api/guest-wifi", { imageBase64: PNG }))
      .json().data.imageUrl as string;
    expect(first).toMatch(/^\/api\/guest-wifi\/[a-f0-9-]{36}\.png$/);
    const image = await party.call(guest, "GET", first);
    expect(image.statusCode).toBe(200);
    expect(image.headers["content-type"]).toBe("image/png");

    const second = (await party.call(party.host, "PUT", "/api/guest-wifi", { imageBase64: GIF }))
      .json().data.imageUrl as string;
    expect(second).toMatch(/\.gif$/);
    expect((await party.call(guest, "GET", "/api/guest-wifi")).json().data.imageUrl).toBe(second);
    expect((await party.call(guest, "GET", first)).statusCode).toBe(404);
    expect(fs.readdirSync(wifiDir())).toEqual([path.basename(second)]);
  });

  it("refuses files that are not images and unsafe names", async () => {
    const notImage = `data:image/png;base64,${Buffer.from("<svg>not an image</svg>").toString("base64")}`;
    const res = await party.call(party.host, "PUT", "/api/guest-wifi", { imageBase64: notImage });
    expect(res.statusCode).toBe(400);
    expect((await party.call(party.host, "GET", "/api/guest-wifi/..%2F..%2Fsecret.png")).statusCode).toBe(404);
    expect((await party.built.fastify.inject({ method: "GET", url: "/api/guest-wifi" })).statusCode).toBe(401);
  });
});
