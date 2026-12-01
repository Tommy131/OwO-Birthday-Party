import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp, type BuiltApp } from "../../../server/app.js";
import { SqliteAuthStore } from "../../../server/features/auth/infrastructure/sqliteAuthStore.js";
import type { SpotifyMetadataPort } from "../../../server/features/spotify-jukebox/domain/spotifyParser.js";
import { loadConfig } from "../../../server/framework/config.js";
import { openDatabase } from "../../../server/framework/database.js";
import { signSessionId } from "../../../server/framework/httpCookies.js";
import { createLogger } from "../../../server/framework/logger.js";

describe("Spotify QR Jukebox Routes & Collaborative Queue RBAC", () => {
  let built: BuiltApp;
  let hostCookie: string;
  let guestACookie: string;
  let guestBCookie: string;
  let roomCode: string;

  beforeEach(async () => {
    const logger = createLogger("test-spotify");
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
    const fakeSpotifyMeta: SpotifyMetadataPort = {
      async resolve(canonicalUrl) {
        return {
          title: `Resolved Track (${canonicalUrl.slice(-6)})`,
          artist: "OwO Party DJ",
          thumbnailUrl: "https://i.scdn.co/image/ab67616d0000b273000000000000000000000001",
        };
      },
    };
    built = createApp({ config, db, logger, spotifyMetadataPort: fakeSpotifyMeta });

    const authStore = new SqliteAuthStore(db);
    const host = authStore.upsertUserFromSso({
      ssoSub: "sp-host",
      username: "host",
      displayName: "Tommy",
      email: null,
      roleIfNewOrWhitelisted: "host",
      isWhitelistedHost: true,
      preferredLocale: "zh-CN",
    });
    const gA = authStore.upsertUserFromSso({
      ssoSub: "sp-guest-a",
      username: "lina",
      displayName: "Lina",
      email: null,
      roleIfNewOrWhitelisted: "guest",
      isWhitelistedHost: false,
      preferredLocale: "de",
    });
    const gB = authStore.upsertUserFromSso({
      ssoSub: "sp-guest-b",
      username: "budi",
      displayName: "Budi",
      email: null,
      roleIfNewOrWhitelisted: "guest",
      isWhitelistedHost: false,
      preferredLocale: "id",
    });

    hostCookie = `${config.sessionCookieName}=${signSessionId(
      authStore.createSession(host.id, 3600).id,
      config.sessionSecret
    )}`;
    guestACookie = `${config.sessionCookieName}=${signSessionId(
      authStore.createSession(gA.id, 3600).id,
      config.sessionSecret
    )}`;
    guestBCookie = `${config.sessionCookieName}=${signSessionId(
      authStore.createSession(gB.id, 3600).id,
      config.sessionSecret
    )}`;

    const roomRes = await built.fastify.inject({
      method: "POST",
      url: "/api/rooms",
      headers: { cookie: hostCookie },
      payload: { name: "Spotify Party Lounge" },
    });
    roomCode = roomRes.json().data.room.code as string;
  });

  afterEach(async () => {
    await built.lifecycle.shutdown("TEST");
  });

  it("enqueues valid Spotify links, rejects invalid URLs, sorts by upvotes, and enforces delete RBAC", async () => {
    // 1. Reject malicious or non-Spotify URLs
    const badRes = await built.fastify.inject({
      method: "POST",
      url: `/api/rooms/${roomCode}/spotify/queue`,
      headers: { cookie: guestACookie },
      payload: { url: "https://evil.example.com/track/4cOdK2wGLETKBW3PvgPWqT" },
    });
    expect(badRes.statusCode).toBe(400);

    // 2. Guest A queues track 1 via URL with query params
    const add1 = await built.fastify.inject({
      method: "POST",
      url: `/api/rooms/${roomCode}/spotify/queue`,
      headers: { cookie: guestACookie },
      payload: {
        url: "https://open.spotify.com/intl-zh/track/4cOdK2wGLETKBW3PvgPWqT?si=abc123",
        note: "Dance floor warm-up!",
      },
    });
    expect(add1.statusCode).toBe(201);
    const id1 = add1.json().data.item.id as string;
    expect(add1.json().data.item.title).toContain("gPWqT");
    expect(add1.json().data.item.embedUrl).toBe(
      "https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT?utm_source=generator&theme=0"
    );

    // 3. Guest B queues track 2 via spotify:track URI
    const add2 = await built.fastify.inject({
      method: "POST",
      url: `/api/rooms/${roomCode}/spotify/queue`,
      headers: { cookie: guestBCookie },
      payload: {
        url: "spotify:track:32OlwWuMpZ6b0aN2RZOeMS",
        title: "Uptown Funk",
      },
    });
    expect(add2.statusCode).toBe(201);
    const id2 = add2.json().data.item.id as string;

    // 4. Host upvotes track 2 so track 2 has 2 votes and rises to top
    const voteRes = await built.fastify.inject({
      method: "POST",
      url: `/api/rooms/${roomCode}/spotify/queue/${id2}/vote`,
      headers: { cookie: hostCookie },
    });
    expect(voteRes.statusCode).toBe(200);
    const sorted = voteRes.json().data.queue as Array<{ id: string; voterIds: string[] }>;
    expect(sorted[0]?.id).toBe(id2);
    expect(sorted[0]?.voterIds).toHaveLength(2);

    // 5. Guest B cannot delete Guest A's track (403)
    const forbidDel = await built.fastify.inject({
      method: "DELETE",
      url: `/api/rooms/${roomCode}/spotify/queue/${id1}`,
      headers: { cookie: guestBCookie },
    });
    expect(forbidDel.statusCode).toBe(403);

    // 6. Guest A can delete their own track (200) and Host can delete Guest B's track (200)
    const ownDel = await built.fastify.inject({
      method: "DELETE",
      url: `/api/rooms/${roomCode}/spotify/queue/${id1}`,
      headers: { cookie: guestACookie },
    });
    expect(ownDel.statusCode).toBe(200);
    expect(ownDel.json().data.queue).toHaveLength(1);

    const hostDel = await built.fastify.inject({
      method: "DELETE",
      url: `/api/rooms/${roomCode}/spotify/queue/${id2}`,
      headers: { cookie: hostCookie },
    });
    expect(hostDel.statusCode).toBe(200);
    expect(hostDel.json().data.queue).toHaveLength(0);

    // 7. Bind & clear Spotify Jam / Collaborative Playlist sessions + check LAN info
    const bindJam = await built.fastify.inject({
      method: "PUT",
      url: `/api/rooms/${roomCode}/spotify/session`,
      headers: { cookie: hostCookie },
      payload: { url: "https://spotify.link/partyJam2026", label: "Tommy Birthday Jam" },
    });
    expect(bindJam.statusCode).toBe(200);
    expect(bindJam.json().data.session).toMatchObject({
      sessionUrl: "https://spotify.link/partyJam2026",
      sessionKind: "jam",
      spotifyUri: null,
      spotifyCodeUrl: null,
      label: "Tommy Birthday Jam",
    });

    const bindCollab = await built.fastify.inject({
      method: "PUT",
      url: `/api/rooms/${roomCode}/spotify/session`,
      headers: { cookie: guestACookie },
      payload: {
        url: "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?pt=collabToken123&si=ignore",
      },
    });
    expect(bindCollab.statusCode).toBe(200);
    expect(bindCollab.json().data.session).toMatchObject({
      sessionUrl: "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?pt=collabToken123",
      sessionKind: "playlist",
      spotifyUri: "spotify:playlist:37i9dQZF1DXcBWIGoYBM5M",
    });
    expect(bindCollab.json().data.session.spotifyCodeUrl).toContain(
      "scannables.scdn.co/uri/plain/svg/ffffff/black/640/"
    );

    const lanRes = await built.fastify.inject({
      method: "GET",
      url: "/api/network/lan-info",
      headers: { cookie: hostCookie },
    });
    expect(lanRes.statusCode).toBe(200);
    expect(Array.isArray(lanRes.json().data.lanOrigins)).toBe(true);

    const clearSess = await built.fastify.inject({
      method: "DELETE",
      url: `/api/rooms/${roomCode}/spotify/session`,
      headers: { cookie: hostCookie },
    });
    expect(clearSess.statusCode).toBe(200);
    expect(clearSess.json().data.session).toBeNull();
  });
});
