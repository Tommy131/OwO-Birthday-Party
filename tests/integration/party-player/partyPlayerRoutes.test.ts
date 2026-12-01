import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { createApp, type BuiltApp } from "../../../server/app.js";
import { SqliteAuthStore } from "../../../server/features/auth/infrastructure/sqliteAuthStore.js";
import { loadConfig } from "../../../server/framework/config.js";
import { openDatabase } from "../../../server/framework/database.js";
import { signSessionId } from "../../../server/framework/httpCookies.js";
import { createLogger } from "../../../server/framework/logger.js";

/** Smallest payload the magic-byte check accepts as MP3, padded to make ranges visible. */
const MP3_BYTES = Buffer.concat([Buffer.from("ID3\x04\x00\x00\x00\x00\x00\x00"), Buffer.alloc(90, 7)]);

describe("Instance-wide party player", () => {
  let built: BuiltApp;
  let uploadDir: string;
  let cookies: Record<"host" | "lina" | "budi", string>;

  beforeEach(async () => {
    uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), "owo-player-"));
    const logger = createLogger("test-player");
    const config = loadConfig(
      {
        port: 0,
        nodeEnv: "test",
        sessionSecret: "0123456789abcdef0123456789abcdef",
        mediaUploadDir: uploadDir,
        maxAudioSizeMb: 1,
      },
      logger,
      {}
    );
    const db = openDatabase(":memory:");
    built = createApp({ config, db, logger });
    const authStore = new SqliteAuthStore(db);
    const cookieFor = (name: string, role: "host" | "guest") => {
      const user = authStore.upsertUserFromSso({
        ssoSub: `player-${name}`,
        username: name,
        displayName: name,
        email: null,
        roleIfNewOrWhitelisted: role,
        isWhitelistedHost: role === "host",
        preferredLocale: "en",
      });
      const session = authStore.createSession(user.id, 3600);
      return `${config.sessionCookieName}=${encodeURIComponent(
        signSessionId(session.id, config.sessionSecret)
      )}`;
    };
    cookies = {
      host: cookieFor("host", "host"),
      lina: cookieFor("lina", "guest"),
      budi: cookieFor("budi", "guest"),
    };
  });

  afterEach(async () => {
    await built.lifecycle.shutdown("TEST");
    fs.rmSync(uploadDir, { recursive: true, force: true });
  });

  const call = (
    method: "GET" | "POST" | "PUT" | "DELETE",
    url: string,
    who?: keyof typeof cookies,
    payload?: object
  ) =>
    built.fastify.inject({
      method,
      url,
      headers: who ? { cookie: cookies[who] } : {},
      ...(payload ? { payload } : {}),
    });

  const upload = (who: keyof typeof cookies, body: Buffer, title = "Cake Song") =>
    built.fastify.inject({
      method: "POST",
      url: `/api/player/tracks/upload?title=${encodeURIComponent(title)}`,
      headers: { cookie: cookies[who], "content-type": "application/octet-stream" },
      payload: body,
    });

  it("requires login and lets only the host control until guest control is switched on", async () => {
    expect((await call("GET", "/api/player")).statusCode).toBe(401);
    expect((await call("POST", "/api/player/control", "lina", { action: "play" })).statusCode).toBe(403);
    expect(
      (await call("PUT", "/api/player/settings", "lina", { guestControl: true })).statusCode
    ).toBe(403);
    expect(
      (await call("POST", "/api/player/speaker", "lina", { deviceId: "device-lina-1" })).statusCode
    ).toBe(403);

    const played = await call("POST", "/api/player/control", "host", {
      action: "select",
      trackId: "builtin-dawn",
    });
    expect(played.json().data.state).toMatchObject({ trackId: "builtin-dawn", isPlaying: true });

    await call("PUT", "/api/player/settings", "host", { guestControl: true });
    const skipped = await call("POST", "/api/player/control", "lina", { action: "next" });
    expect(skipped.statusCode).toBe(200);
    expect(skipped.json().data.state.trackId).toBe("builtin-night");
  });

  it("accepts reports only from the speaker device and advances once when a track ends", async () => {
    await call("POST", "/api/player/speaker", "host", { deviceId: "device-tv-0001" });
    const start = (await call("POST", "/api/player/control", "host", { action: "play" })).json().data
      .state as { revision: number; trackId: string };

    const report = (deviceId: string, extra: object) =>
      call("POST", "/api/player/speaker/report", "host", {
        deviceId,
        revision: start.revision,
        positionSec: 3,
        durationSec: 16,
        ...extra,
      });

    expect((await report("device-other-9", {})).statusCode).toBe(409);
    expect((await report("device-tv-0001", {})).statusCode).toBe(200);
    expect((await call("GET", "/api/player", "lina")).json().data.state.durationSec).toBe(16);

    await report("device-tv-0001", { endedTrackId: start.trackId });
    await report("device-tv-0001", { endedTrackId: start.trackId });
    const after = (await call("GET", "/api/player", "lina")).json().data.state;
    expect(after).toMatchObject({ trackId: "builtin-upbeat", isPlaying: true, durationSec: null });

    const released = await call("DELETE", "/api/player/speaker", "host");
    expect(released.json().data.state).toMatchObject({ speaker: null, isPlaying: false });
  });

  it("stores verified uploads, serves byte ranges and limits who may remove them", async () => {
    // Anonymous callers are turned away before the size limit is even considered.
    const anonymous = await built.fastify.inject({
      method: "POST",
      url: "/api/player/tracks/upload",
      headers: { "content-type": "application/octet-stream" },
      payload: Buffer.alloc(2 * 1024 * 1024),
    });
    expect(anonymous.statusCode).toBe(401);
    expect((await upload("lina", Buffer.from("<script>alert(1)</script>"))).statusCode).toBe(400);
    expect(
      (await upload("lina", Buffer.concat([MP3_BYTES, Buffer.alloc(1024 * 1024)]))).statusCode
    ).toBe(413);
    expect(
      (await call("POST", "/api/player/tracks/url", "lina", { url: "http://x.test/a.mp3" })).statusCode
    ).toBe(400);

    const added = await upload("lina", MP3_BYTES);
    expect(added.statusCode).toBe(201);
    const track = (added.json().data.tracks as Array<{ id: string; url: string; title: string }>).at(-1)!;
    expect(track.title).toBe("Cake Song");

    expect((await call("GET", track.url)).statusCode).toBe(401);
    const part = await built.fastify.inject({
      method: "GET",
      url: track.url,
      headers: { cookie: cookies.budi, range: "bytes=10-19" },
    });
    expect(part.statusCode).toBe(206);
    expect(part.headers["content-range"]).toBe(`bytes 10-19/${MP3_BYTES.length}`);
    expect(part.headers["cache-control"]).toBe("private, no-store");
    expect(part.rawPayload).toEqual(MP3_BYTES.subarray(10, 20));
    const whole = await call("GET", track.url, "budi");
    expect(whole.statusCode).toBe(200);
    expect(whole.rawPayload).toEqual(MP3_BYTES);

    await call("POST", "/api/player/control", "host", { action: "select", trackId: track.id });
    expect((await call("DELETE", `/api/player/tracks/${track.id}`, "budi")).statusCode).toBe(403);
    expect((await call("DELETE", "/api/player/tracks/builtin-lobby", "host")).statusCode).toBe(404);
    expect((await call("DELETE", `/api/player/tracks/${track.id}`, "lina")).statusCode).toBe(200);
    expect((await call("GET", track.url, "budi")).statusCode).toBe(404);
    expect((await call("GET", "/api/player", "host")).json().data.state.trackId).not.toBe(track.id);
  });

  it("keeps one host-managed Jam link and rejects anything that is not a Jam", async () => {
    const playlist = "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M";
    expect((await call("PUT", "/api/player/jam", "host", { url: playlist })).statusCode).toBe(400);
    expect(
      (await call("PUT", "/api/player/jam", "lina", { url: "https://spotify.link/abc123" })).statusCode
    ).toBe(403);
    const bound = await call("PUT", "/api/player/jam", "host", {
      url: "https://spotify.link/partyJam2026",
      label: "Rooftop Jam",
    });
    expect(bound.json().data.state.jam).toMatchObject({
      url: "https://spotify.link/partyJam2026",
      label: "Rooftop Jam",
    });
    expect((await call("GET", "/api/player", "budi")).json().data.state.jam.label).toBe("Rooftop Jam");
    expect((await call("DELETE", "/api/player/jam", "host")).json().data.state.jam).toBeNull();
  });

  it("pushes state to every signed-in listener without a room", async () => {
    const address = await built.fastify.listen({ port: 0, host: "127.0.0.1" });
    const url = `ws://127.0.0.1:${new URL(address).port}/ws?scope=player`;
    await expect(
      new Promise((resolve, reject) => {
        const anonymous = new WebSocket(url);
        anonymous.once("open", resolve);
        anonymous.once("error", reject);
      })
    ).rejects.toThrow();

    const messages: Array<{ type: string; payload: { state?: { isPlaying: boolean } } }> = [];
    const listener = new WebSocket(url, { headers: { cookie: cookies.budi } });
    listener.on("message", (raw) => messages.push(JSON.parse(raw.toString("utf8"))));
    await new Promise((resolve) => listener.once("open", resolve));
    await call("POST", "/api/player/control", "host", { action: "play" });
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(
      messages.some((m) => m.type === "player.state.updated" && m.payload.state?.isPlaying)
    ).toBe(true);
    listener.close();
  });
});
