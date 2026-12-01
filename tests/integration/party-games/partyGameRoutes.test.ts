import { afterEach, beforeEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { createApp, type BuiltApp } from "../../../server/app.js";
import { SqliteAuthStore } from "../../../server/features/auth/infrastructure/sqliteAuthStore.js";
import { loadConfig } from "../../../server/framework/config.js";
import { openDatabase } from "../../../server/framework/database.js";
import { signSessionId } from "../../../server/framework/httpCookies.js";
import { createLogger } from "../../../server/framework/logger.js";

describe("M3 & M4 Party Games Authoritative Lock, Role Isolation & Battle Report", () => {
  let built: BuiltApp;
  let hostCookie: string;
  let guestCookie: string;
  let allUserCookies: Array<{ userId: string; cookie: string }> = [];
  let roomCode: string;

  beforeEach(async () => {
    const logger = createLogger("test-games");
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
      ssoSub: "gm-host",
      username: "agent",
      displayName: "Tommy",
      email: null,
      roleIfNewOrWhitelisted: "host",
      isWhitelistedHost: true,
      preferredLocale: "zh-CN",
    });
    const hostSess = authStore.createSession(host.id, 3600);
    hostCookie = `${config.sessionCookieName}=${signSessionId(hostSess.id, config.sessionSecret)}`;

    allUserCookies = [{ userId: host.id, cookie: hostCookie }];
    const cookies: string[] = [hostCookie];
    for (let i = 1; i <= 5; i += 1) {
      const g = authStore.upsertUserFromSso({
        ssoSub: `gm-guest-${i}`,
        username: `guest${i}`,
        displayName: `Friend ${i}`,
        email: null,
        roleIfNewOrWhitelisted: "guest",
        isWhitelistedHost: false,
        preferredLocale: "en",
      });
      const sess = authStore.createSession(g.id, 3600);
      const gCookie = `${config.sessionCookieName}=${signSessionId(sess.id, config.sessionSecret)}`;
      cookies.push(gCookie);
      allUserCookies.push({ userId: g.id, cookie: gCookie });
    }
    guestCookie = cookies[1]!;

    const roomRes = await built.fastify.inject({
      method: "POST",
      url: "/api/rooms",
      headers: { cookie: hostCookie },
      payload: { name: "Game Lounge" },
    });
    roomCode = roomRes.json().data.room.code as string;

    for (const c of cookies.slice(1)) {
      await built.fastify.inject({
        method: "POST",
        url: `/api/rooms/${roomCode}/join`,
        headers: { cookie: c },
      });
    }
  });

  afterEach(async () => {
    await built.lifecycle.shutdown("TEST");
  });

  it("enforces single-game 409 lock, isolates private roles, generates AI report, and persists missions/trivia", async () => {
    // 1. Start Werewolf
    const startRes = await built.fastify.inject({
      method: "POST",
      url: `/api/rooms/${roomCode}/game/start`,
      headers: { cookie: hostCookie },
      payload: { game: "werewolf" },
    });
    expect(startRes.statusCode).toBe(201);
    expect(startRes.json().data.activeGame).toBe("werewolf");
    expect(startRes.json().data.myPrivateRole).toBeTruthy();

    // 2. Starting a second concurrent game is blocked with 409 Conflict
    const conflictRes = await built.fastify.inject({
      method: "POST",
      url: `/api/rooms/${roomCode}/game/start`,
      headers: { cookie: hostCookie },
      payload: { game: "undercover" },
    });
    expect(conflictRes.statusCode).toBe(409);

    // 3. Guest view masks hidden roles of living other players EVEN if godView=1 is requested,
    // while Host view with godView=1 sees the true roles
    const guestView = await built.fastify.inject({
      method: "GET",
      url: `/api/rooms/${roomCode}/game?godView=1`,
      headers: { cookie: guestCookie },
    });
    expect(guestView.statusCode).toBe(200);
    const gvData = guestView.json().data as {
      myPrivateRole: string;
      state: { players: Array<{ userId: string; role: string }> };
    };
    expect(gvData.myPrivateRole).toBeTruthy();
    expect(gvData.state.players.filter((p) => p.role === "werewolf").length).toBeLessThanOrEqual(
      gvData.myPrivateRole === "werewolf" ? 1 : 0
    );

    const hostGodView = await built.fastify.inject({
      method: "GET",
      url: `/api/rooms/${roomCode}/game?godView=1`,
      headers: { cookie: hostCookie },
    });
    expect(hostGodView.statusCode).toBe(200);
    const hvData = hostGodView.json().data as {
      state: { players: Array<{ role: string }> };
    };
    expect(hvData.state.players.some((p) => p.role === "werewolf")).toBe(true);
    expect(hvData.state.players.some((p) => p.role === "seer")).toBe(true);

    // 4. Step Werewolf & request AI Battle Report
    const stepRes = await built.fastify.inject({
      method: "POST",
      url: `/api/rooms/${roomCode}/game/step`,
      headers: { cookie: hostCookie },
      payload: {},
    });
    expect(stepRes.statusCode).toBe(200);

    const reportRes = await built.fastify.inject({
      method: "POST",
      url: `/api/rooms/${roomCode}/game/report`,
      headers: { cookie: hostCookie },
      payload: { locale: "zh-CN" },
    });
    expect(reportRes.statusCode).toBe(200);
    expect(reportRes.json().data.text.length).toBeGreaterThan(5);

    // 5. Fetch live Missions & Trivia catalog, then End Werewolf -> unlock -> start Missions & claim
    const catRes = await built.fastify.inject({
      method: "GET",
      url: `/api/rooms/${roomCode}/game/catalog`,
      headers: { cookie: guestCookie },
    });
    expect(catRes.statusCode).toBe(200);
    const catData = catRes.json().data as {
      missions: unknown[];
      trivia: unknown[];
      undercoverWordCount: number;
    };
    expect(catData.missions.length).toBeGreaterThanOrEqual(3);
    expect(catData.trivia.length).toBeGreaterThanOrEqual(2);
    expect(catData.undercoverWordCount).toBeGreaterThanOrEqual(12);

    const endRes = await built.fastify.inject({
      method: "POST",
      url: `/api/rooms/${roomCode}/game/end`,
      headers: { cookie: hostCookie },
    });
    expect(endRes.statusCode).toBe(200);
    expect(endRes.json().data.activeGame).toBeNull();

    await built.fastify.inject({
      method: "POST",
      url: `/api/rooms/${roomCode}/game/start`,
      headers: { cookie: hostCookie },
      payload: { game: "missions" },
    });
    const mRes = await built.fastify.inject({
      method: "POST",
      url: `/api/rooms/${roomCode}/game/missions/mis-1/toggle`,
      headers: { cookie: guestCookie },
    });
    expect(mRes.statusCode).toBe(200);
  });

  it("delivers private WS wake cues strictly to matching living Werewolf players during night_wolf", async () => {
    const address = await built.fastify.listen({ port: 0, host: "127.0.0.1" });
    const wsBase = address.replace("http://", "ws://");

    const openWs = (cookie: string) =>
      new Promise<{ ws: WebSocket; msgs: Array<{ channel: string; type: string; payload: Record<string, unknown> }> }>(
        (resolve, reject) => {
          const msgs: Array<{ channel: string; type: string; payload: Record<string, unknown> }> = [];
          const ws = new WebSocket(`${wsBase}/ws?room=${roomCode}`, { headers: { cookie } });
          ws.on("message", (raw) => {
            msgs.push(JSON.parse(raw.toString("utf8")) as { channel: string; type: string; payload: Record<string, unknown> });
          });
          ws.once("open", () => resolve({ ws, msgs }));
          ws.once("error", reject);
        }
      );

    // Start Werewolf in night_guard phase
    const startRes = await built.fastify.inject({
      method: "POST",
      url: `/api/rooms/${roomCode}/game/start`,
      headers: { cookie: hostCookie },
      payload: { game: "werewolf", godView: true },
    });
    expect(startRes.statusCode).toBe(201);
    const players = startRes.json().data.state.players as Array<{ userId: string; role: string }>;
    const wolfUser = players.find((p) => p.role === "werewolf")!;
    const villagerUser = players.find((p) => p.role === "villager")!;

    const wolfEntry = allUserCookies.find((u) => u.userId === wolfUser.userId)!;
    const villagerEntry = allUserCookies.find((u) => u.userId === villagerUser.userId)!;

    const wolfConn = await openWs(wolfEntry.cookie);
    const villagerConn = await openWs(villagerEntry.cookie);

    // Step night_guard -> night_wolf
    const stepRes = await built.fastify.inject({
      method: "POST",
      url: `/api/rooms/${roomCode}/game/step`,
      headers: { cookie: hostCookie },
      payload: {},
    });
    expect(stepRes.statusCode).toBe(200);
    expect(stepRes.json().data.state.phase).toBe("night_wolf");

    await new Promise((r) => setTimeout(r, 80));

    const wolfWakes = wolfConn.msgs.filter((m) => m.channel === "private" && m.type === "game.private.wake");
    const villagerWakes = villagerConn.msgs.filter((m) => m.channel === "private" && m.type === "game.private.wake");

    expect(wolfWakes.length).toBeGreaterThanOrEqual(1);
    expect(wolfWakes[0]?.payload).toEqual({ phase: "night_wolf", role: "werewolf" });
    expect(villagerWakes).toHaveLength(0);

    wolfConn.ws.close();
    villagerConn.ws.close();
  });
});
