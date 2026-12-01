/**
 * A real application on an in-memory database with pre-signed sessions. This exists only in the
 * test tree: production has no way to sign in without OwO SSO.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { LightMyRequestResponse } from "fastify";
import { createApp, type AppDependencies, type BuiltApp } from "../../../server/app.js";
import type { SupportedLocale } from "../../../server/features/auth/domain/types.js";
import { SqliteAuthStore } from "../../../server/features/auth/infrastructure/sqliteAuthStore.js";
import { loadConfig, type AppConfig } from "../../../server/framework/config.js";
import { openDatabase } from "../../../server/framework/database.js";
import { signSessionId } from "../../../server/framework/httpCookies.js";
import { createLogger } from "../../../server/framework/logger.js";

export interface TestUser {
  userId: string;
  name: string;
  cookieName: string;
  cookieValue: string;
  /** Ready-made `Cookie` header. */
  cookie: string;
}

export interface TestParty {
  built: BuiltApp;
  host: TestUser;
  guests: TestUser[];
  addUser(name: string, role?: "host" | "guest", locale?: SupportedLocale): TestUser;
  /** Creates a room as the host and joins every given guest. Returns the room code. */
  openRoom(guests?: TestUser[], name?: string): Promise<string>;
  call(
    user: TestUser,
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    url: string,
    payload?: object
  ): Promise<LightMyRequestResponse>;
  close(): Promise<void>;
}

export async function createTestParty(
  options: {
    guests?: number;
    config?: Partial<AppConfig>;
    deps?: Partial<AppDependencies>;
  } = {}
): Promise<TestParty> {
  const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), "owo-test-"));
  const logger = createLogger("test");
  logger.info = () => {};
  logger.warn = () => {};
  const config = loadConfig(
    {
      port: 0,
      nodeEnv: "test",
      sessionSecret: "0123456789abcdef0123456789abcdef",
      mediaUploadDir: uploadDir,
      ...options.config,
    },
    logger,
    {}
  );
  const db = openDatabase(":memory:");
  const built = createApp({ config, db, logger, ...options.deps });
  const authStore = new SqliteAuthStore(db);
  let counter = 0;

  const addUser: TestParty["addUser"] = (name, role = "guest", locale = "en") => {
    counter += 1;
    const user = authStore.upsertUserFromSso({
      ssoSub: `test-${counter}`,
      username: `user${counter}`,
      displayName: name,
      email: null,
      roleIfNewOrWhitelisted: role,
      isWhitelistedHost: role === "host",
      preferredLocale: locale,
    });
    const session = authStore.createSession(user.id, 3600);
    const cookieValue = signSessionId(session.id, config.sessionSecret);
    return {
      userId: user.id,
      name,
      cookieName: config.sessionCookieName,
      cookieValue,
      cookie: `${config.sessionCookieName}=${cookieValue}`,
    };
  };

  const host = addUser("Tommy", "host", "zh-CN");
  const guests = Array.from({ length: options.guests ?? 0 }, (_, i) => addUser(`Friend ${i + 1}`));

  const call: TestParty["call"] = (user, method, url, payload) =>
    built.fastify.inject({
      method,
      url,
      headers: { cookie: user.cookie },
      ...(payload ? { payload } : {}),
    });

  return {
    built,
    host,
    guests,
    addUser,
    call,
    async openRoom(joiners = guests, name = "Test Party") {
      const created = await call(host, "POST", "/api/rooms", { name });
      const code = created.json().data.room.code as string;
      for (const guest of joiners) {
        await call(guest, "POST", `/api/rooms/${code}/join`);
      }
      return code;
    },
    async close() {
      await built.lifecycle.shutdown("TEST");
      fs.rmSync(uploadDir, { recursive: true, force: true });
    },
  };
}
