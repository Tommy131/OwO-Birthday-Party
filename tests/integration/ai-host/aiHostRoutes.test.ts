import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp, type BuiltApp } from "../../../server/app.js";
import type { LocalTtsPort } from "../../../server/features/ai-host/domain/ports.js";
import { SqliteAuthStore } from "../../../server/features/auth/infrastructure/sqliteAuthStore.js";
import { loadConfig } from "../../../server/framework/config.js";
import { openDatabase } from "../../../server/framework/database.js";
import { signSessionId } from "../../../server/framework/httpCookies.js";
import { createLogger } from "../../../server/framework/logger.js";

describe("AI Host status route", () => {
  let built: BuiltApp;
  let userCookie: string;
  let guestCookie: string;

  beforeEach(() => {
    const logger = createLogger("test-ai-host");
    const config = loadConfig(
      {
        port: 0,
        nodeEnv: "test",
        sessionSecret: "0123456789abcdef0123456789abcdef",
        cosyVoiceEnabled: true,
      },
      logger,
      {}
    );
    const db = openDatabase(":memory:");
    const fakeTtsPort: LocalTtsPort = {
      async checkHealth() {
        return true;
      },
      voiceFor: () => "test/voice",
      async synthesize(text, locale) {
        return { mode: "browser-speech-fallback", fallbackText: text, locale };
      },
    };

    built = createApp({ config, db, logger, ttsPort: fakeTtsPort });
    const authStore = new SqliteAuthStore(db);
    const user = authStore.upsertUserFromSso({
      ssoSub: "ai-test-user",
      username: "ai_guest",
      displayName: "AI Guest",
      email: null,
      roleIfNewOrWhitelisted: "host",
      isWhitelistedHost: true,
      preferredLocale: "zh-CN",
    });
    const session = authStore.createSession(user.id, 3600);
    userCookie = `${config.sessionCookieName}=${signSessionId(session.id, config.sessionSecret)}`;
    const guest = authStore.upsertUserFromSso({
      ssoSub: "ai-test-guest",
      username: "guest",
      displayName: "Guest",
      email: null,
      roleIfNewOrWhitelisted: "guest",
      isWhitelistedHost: false,
      preferredLocale: "en",
    });
    const guestSession = authStore.createSession(guest.id, 3600);
    guestCookie = `${config.sessionCookieName}=${signSessionId(guestSession.id, config.sessionSecret)}`;
  });

  afterEach(async () => {
    await built.lifecycle.shutdown("TEST");
  });

  it("requires auth on /api/ai-host/status and shows the gateway status to the host only", async () => {
    const unauth = await built.fastify.inject({ method: "GET", url: "/api/ai-host/status" });
    expect(unauth.statusCode).toBe(401);
    const asGuest = await built.fastify.inject({
      method: "GET",
      url: "/api/ai-host/status",
      headers: { cookie: guestCookie },
    });
    expect(asGuest.statusCode).toBe(403);

    const okRes = await built.fastify.inject({
      method: "GET",
      url: "/api/ai-host/status",
      headers: { cookie: userCookie },
    });
    expect(okRes.statusCode).toBe(200);
    expect(okRes.json().data.cosyVoice).toMatchObject({
      enabled: true,
      reachable: true,
    });
  });
});
