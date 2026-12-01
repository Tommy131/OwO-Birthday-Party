import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp, type BuiltApp } from "../../../server/app.js";
import { SqliteAuthStore } from "../../../server/features/auth/infrastructure/sqliteAuthStore.js";
import { loadConfig } from "../../../server/framework/config.js";
import { openDatabase } from "../../../server/framework/database.js";
import { signSessionId } from "../../../server/framework/httpCookies.js";
import { createLogger } from "../../../server/framework/logger.js";

const VALID_PNG_BASE64 =
  "data:image/png;base64," +
  Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  ]).toString("base64");

describe("M2 Photo Wall, Media Serving, Reactions & Album Export", () => {
  let built: BuiltApp;
  let uploadDir: string;
  let hostCookie: string;
  let roomCode: string;

  beforeEach(async () => {
    uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), "owo-photos-"));
    const logger = createLogger("test-photos");
    const config = loadConfig(
      {
        port: 0,
        nodeEnv: "test",
        sessionSecret: "0123456789abcdef0123456789abcdef",
        mediaUploadDir: uploadDir,
      },
      logger,
      {}
    );
    const db = openDatabase(":memory:");
    built = createApp({ config, db, logger });

    const authStore = new SqliteAuthStore(db);
    const host = authStore.upsertUserFromSso({
      ssoSub: "pw-host",
      username: "agent",
      displayName: "Tommy (Host)",
      email: null,
      roleIfNewOrWhitelisted: "host",
      isWhitelistedHost: true,
      preferredLocale: "zh-CN",
    });
    const hostSession = authStore.createSession(host.id, 3600);
    hostCookie = `${config.sessionCookieName}=${signSessionId(hostSession.id, config.sessionSecret)}`;

    const roomRes = await built.fastify.inject({
      method: "POST",
      url: "/api/rooms",
      headers: { cookie: hostCookie },
      payload: { name: "Birthday Polaroid Studio" },
    });
    roomCode = roomRes.json().data.room.code as string;
  });

  afterEach(async () => {
    await built.lifecycle.shutdown("TEST");
    fs.rmSync(uploadDir, { recursive: true, force: true });
  });

  it("validates image magic bytes, persists photos & positions, toggles per-user reactions, exports HTML album & stores danmu", async () => {
    // 1. Reject spoofed non-image payload even if tagged image/png
    const spoofed = Buffer.from("<script>alert(1)</script>", "utf8").toString("base64");
    const badRes = await built.fastify.inject({
      method: "POST",
      url: `/api/rooms/${roomCode}/photos`,
      headers: { cookie: hostCookie },
      payload: {
        imageBase64: `data:image/png;base64,${spoofed}`,
        captionText: "Bad File",
        wishOriginal: "Oops",
        naturalWidth: 400,
        naturalHeight: 400,
      },
    });
    expect(badRes.statusCode).toBe(400);

    // 2. Upload valid PNG binary
    const goodRes = await built.fastify.inject({
      method: "POST",
      url: `/api/rooms/${roomCode}/photos`,
      headers: { cookie: hostCookie },
      payload: {
        imageBase64: VALID_PNG_BASE64,
        captionText: "Cake Cutting",
        wishOriginal: "生日快乐！",
        naturalWidth: 420,
        naturalHeight: 580,
      },
    });
    expect(goodRes.statusCode).toBe(201);
    const uploaded = goodRes.json().data.photo as {
      id: string;
      imageUrl: string;
      naturalWidth: number;
      naturalHeight: number;
    };
    expect(uploaded.naturalWidth).toBe(420);
    expect(uploaded.naturalHeight).toBe(580);

    // 3. Serve persisted image with nosniff
    const mediaRes = await built.fastify.inject({
      method: "GET",
      url: uploaded.imageUrl,
      headers: { cookie: hostCookie },
    });
    expect(mediaRes.statusCode).toBe(200);
    expect(mediaRes.headers["content-type"]).toBe("image/png");
    expect(mediaRes.headers["x-content-type-options"]).toBe("nosniff");
    expect(mediaRes.headers["cache-control"]).toBe("private, no-store");

    // 4. Drag / position update
    const moveRes = await built.fastify.inject({
      method: "PATCH",
      url: `/api/rooms/${roomCode}/photos/${uploaded.id}/position`,
      headers: { cookie: hostCookie },
      payload: { x: 420, y: 260, bringToFront: true },
    });
    expect(moveRes.statusCode).toBe(200);
    expect(moveRes.json().data.x).toBe(420);
    expect(moveRes.json().data.zIndex).toBeGreaterThan(1);

    // 5. Per-user reaction add & toggle removal
    const r1 = await built.fastify.inject({
      method: "POST",
      url: `/api/rooms/${roomCode}/photos/${uploaded.id}/reactions`,
      headers: { cookie: hostCookie },
      payload: { reaction: "cake" },
    });
    expect(r1.statusCode).toBe(200);
    expect(r1.json().data.reactionUsers.cake).toHaveLength(1);

    const r2 = await built.fastify.inject({
      method: "POST",
      url: `/api/rooms/${roomCode}/photos/${uploaded.id}/reactions`,
      headers: { cookie: hostCookie },
      payload: { reaction: "cake" },
    });
    expect(r2.statusCode).toBe(200);
    expect(r2.json().data.reactionUsers.cake).toHaveLength(0);

    // 6. Export standalone offline HTML memory album
    const exportRes = await built.fastify.inject({
      method: "GET",
      url: `/api/rooms/${roomCode}/photos/export`,
      headers: { cookie: hostCookie },
    });
    expect(exportRes.statusCode).toBe(200);
    expect(exportRes.headers["content-type"]).toContain("text/html");
    expect(exportRes.body).toContain("Cake Cutting");
    expect(exportRes.body).toContain("data:image/png;base64,");

    // 7. Danmu live wishes
    const dmRes = await built.fastify.inject({
      method: "POST",
      url: `/api/rooms/${roomCode}/danmu`,
      headers: { cookie: hostCookie },
      payload: { text: "Cheers from Munich!", locale: "en" },
    });
    expect(dmRes.statusCode).toBe(201);

    const dmList = await built.fastify.inject({
      method: "GET",
      url: `/api/rooms/${roomCode}/danmu`,
      headers: { cookie: hostCookie },
    });
    expect(dmList.statusCode).toBe(200);
    expect(dmList.json().data.danmu).toHaveLength(1);
  });
});
