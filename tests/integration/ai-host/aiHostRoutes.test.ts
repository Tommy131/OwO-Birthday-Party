import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp, type BuiltApp } from "../../../server/app.js";
import type { LocalTtsPort } from "../../../server/features/ai-host/domain/ports.js";
import { SqliteAuthStore } from "../../../server/features/auth/infrastructure/sqliteAuthStore.js";
import { loadConfig } from "../../../server/framework/config.js";
import { openDatabase } from "../../../server/framework/database.js";
import { signSessionId } from "../../../server/framework/httpCookies.js";
import { createLogger } from "../../../server/framework/logger.js";

describe("AI Host CosyVoice Status & Speech Synthesis Routes", () => {
  let built: BuiltApp;
  let userCookie: string;
  let nextTtsMode: "cosyvoice-audio" | "browser-speech-fallback" = "cosyvoice-audio";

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
      async synthesize(text, locale) {
        if (nextTtsMode === "cosyvoice-audio") {
          return {
            mode: "cosyvoice-audio",
            mimeType: "audio/wav",
            audioBase64: Buffer.from("RIFF_MOCK_WAV").toString("base64"),
            fallbackText: text,
            locale,
          };
        }
        return {
          mode: "browser-speech-fallback",
          fallbackText: text,
          locale,
        };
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
  });

  afterEach(async () => {
    await built.lifecycle.shutdown("TEST");
  });

  it("requires auth on /api/ai-host/status and returns CosyVoice status when signed in", async () => {
    const unauth = await built.fastify.inject({ method: "GET", url: "/api/ai-host/status" });
    expect(unauth.statusCode).toBe(401);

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

  it("validates input and returns cosyvoice audio or browser fallback from POST /api/ai-host/speak", async () => {
    const badRes = await built.fastify.inject({
      method: "POST",
      url: "/api/ai-host/speak",
      headers: { cookie: userCookie },
      payload: { text: "   ", locale: "zh-CN" },
    });
    expect(badRes.statusCode).toBe(400);

    nextTtsMode = "cosyvoice-audio";
    const audioRes = await built.fastify.inject({
      method: "POST",
      url: "/api/ai-host/speak",
      headers: { cookie: userCookie },
      payload: { text: "天黑请闭眼", locale: "zh-CN" },
    });
    expect(audioRes.statusCode).toBe(200);
    expect(audioRes.json().data).toMatchObject({
      mode: "cosyvoice-audio",
      mimeType: "audio/wav",
      audioBase64: Buffer.from("RIFF_MOCK_WAV").toString("base64"),
      fallbackText: "天黑请闭眼",
      locale: "zh-CN",
    });

    nextTtsMode = "browser-speech-fallback";
    const fallbackRes = await built.fastify.inject({
      method: "POST",
      url: "/api/ai-host/speak",
      headers: { cookie: userCookie },
      payload: { text: "Night falls", locale: "en" },
    });
    expect(fallbackRes.statusCode).toBe(200);
    expect(fallbackRes.json().data).toMatchObject({
      mode: "browser-speech-fallback",
      fallbackText: "Night falls",
      locale: "en",
    });
  });
});
