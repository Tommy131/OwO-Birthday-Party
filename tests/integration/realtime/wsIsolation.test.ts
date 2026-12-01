import { afterEach, beforeEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { createApp, type BuiltApp } from "../../../server/app.js";
import { SqliteAuthStore } from "../../../server/features/auth/infrastructure/sqliteAuthStore.js";
import { loadConfig } from "../../../server/framework/config.js";
import { openDatabase } from "../../../server/framework/database.js";
import { signSessionId } from "../../../server/framework/httpCookies.js";
import { createLogger } from "../../../server/framework/logger.js";

interface WsEnvelope {
  channel: "public" | "private";
  type: string;
  payload: Record<string, unknown>;
}

function connectWs(url: string, cookie?: string): Promise<{ ws: WebSocket; messages: WsEnvelope[] }> {
  return new Promise((resolve, reject) => {
    const messages: WsEnvelope[] = [];
    const ws = new WebSocket(url, cookie ? { headers: { cookie } } : undefined);
    ws.on("message", (raw) => {
      messages.push(JSON.parse(raw.toString("utf8")) as WsEnvelope);
    });
    ws.once("open", () => resolve({ ws, messages }));
    ws.once("error", (err) => reject(err));
  });
}

describe("FR-4 / NFR-3 Dual-Channel WebSocket Auth & Private Isolation", () => {
  let built: BuiltApp;
  let baseWsUrl: string;
  let hostUserId: string;
  let guestUserId: string;
  let hostCookie: string;
  let guestCookie: string;
  let roomCode: string;

  beforeEach(async () => {
    const logger = createLogger("test-ws");
    const config = loadConfig(
      {
        port: 0,
        nodeEnv: "test",
        sessionSecret: "0123456789abcdef0123456789abcdef",
      },
      logger,
      {}
    );
    const db = openDatabase(":memory:");
    built = createApp({ config, db, logger });

    const authStore = new SqliteAuthStore(db);
    const host = authStore.upsertUserFromSso({
      ssoSub: "ws-host",
      username: "agent",
      displayName: "Host",
      email: null,
      roleIfNewOrWhitelisted: "host",
      isWhitelistedHost: true,
      preferredLocale: "zh-CN",
    });
    const guest = authStore.upsertUserFromSso({
      ssoSub: "ws-guest",
      username: "budi",
      displayName: "Budi",
      email: null,
      roleIfNewOrWhitelisted: "guest",
      isWhitelistedHost: false,
      preferredLocale: "id",
    });

    hostUserId = host.id;
    guestUserId = guest.id;
    const s1 = authStore.createSession(host.id, 3600);
    const s2 = authStore.createSession(guest.id, 3600);
    hostCookie = `${config.sessionCookieName}=${encodeURIComponent(signSessionId(s1.id, config.sessionSecret))}`;
    guestCookie = `${config.sessionCookieName}=${encodeURIComponent(signSessionId(s2.id, config.sessionSecret))}`;

    const roomRes = await built.fastify.inject({
      method: "POST",
      url: "/api/rooms",
      headers: { cookie: hostCookie },
      payload: { name: "Test Party Room" },
    });
    roomCode = roomRes.json().data.room.code as string;

    await built.fastify.inject({
      method: "POST",
      url: `/api/rooms/${roomCode}/join`,
      headers: { cookie: guestCookie },
    });

    const address = await built.fastify.listen({ port: 0, host: "127.0.0.1" });
    const port = new URL(address).port;
    baseWsUrl = `ws://127.0.0.1:${port}/ws`;
  });

  afterEach(async () => {
    await built.lifecycle.shutdown("TEST");
  });

  it("rejects unauthenticated WS upgrade and isolates private events strictly to target user", async () => {
    // 1. Unauthenticated upgrade MUST fail
    await expect(connectWs(`${baseWsUrl}?room=${roomCode}`)).rejects.toThrow();

    // 2. Host and Guest both connect with valid HttpOnly Session Cookies
    const hostConn = await connectWs(`${baseWsUrl}?room=${roomCode}`, hostCookie);
    const guestConn = await connectWs(`${baseWsUrl}?room=${roomCode}`, guestCookie);

    await new Promise((r) => setTimeout(r, 50));

    // 3. Public broadcast reaches both
    built.realtimeHub.broadcastPublic(roomCode, {
      type: "party.announcement",
      payload: { text: "Welcome everyone!" },
    });

    // 4. Private cue sent ONLY to Guest MUST NOT reach Host
    const delivered = built.realtimeHub.sendPrivate(roomCode, guestUserId, {
      type: "werewolf.wake",
      payload: { secretRole: "seer", cue: "vibrate" },
    });
    expect(delivered).toBe(1);

    await new Promise((r) => setTimeout(r, 80));

    expect(
      hostConn.messages.some(
        (m) => m.channel === "public" && m.type === "party.announcement"
      )
    ).toBe(true);
    expect(
      guestConn.messages.some(
        (m) => m.channel === "public" && m.type === "party.announcement"
      )
    ).toBe(true);

    expect(
      guestConn.messages.some(
        (m) => m.channel === "private" && m.type === "werewolf.wake"
      )
    ).toBe(true);
    expect(
      hostConn.messages.some((m) => m.channel === "private")
    ).toBe(false);

    // Ensure hostUserId didn't accidentally receive guest secrets
    expect(hostUserId).not.toBe(guestUserId);

    hostConn.ws.close();
    guestConn.ws.close();
  });
});
