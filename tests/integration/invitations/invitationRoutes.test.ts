import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp, type BuiltApp } from "../../../server/app.js";
import { SqliteAuthStore } from "../../../server/features/auth/infrastructure/sqliteAuthStore.js";
import type { GeocodingPort } from "../../../server/features/invitations/domain/geocoding.js";
import { loadConfig } from "../../../server/framework/config.js";
import { openDatabase } from "../../../server/framework/database.js";
import { signSessionId } from "../../../server/framework/httpCookies.js";
import { createLogger } from "../../../server/framework/logger.js";
import { ok } from "../../../server/framework/result.js";

describe("FR-8 Multilingual Invitations, OpenStreetMap Geocoding & Mandatory SSO RSVP", () => {
  let built: BuiltApp;
  let hostCookie: string;
  let guestCookie: string;

  beforeEach(() => {
    const logger = createLogger("test-invites");
    const config = loadConfig(
      {
        nodeEnv: "test",
        appBaseUrl: "http://127.0.0.1:3000",
        sessionSecret: "0123456789abcdef0123456789abcdef",
      },
      logger,
      {}
    );
    const db = openDatabase(":memory:");

    const mockGeo: GeocodingPort = {
      async search(query, locale) {
        return ok([
          {
            shortLabel: `Marienplatz (${locale})`,
            formatted: `Marienplatz 1, 80331 Munich (${locale})`,
            city: "Munich",
            displayName: `${query}, Marienplatz, Munich, Germany`,
            lat: 48.137154,
            lng: 11.576124,
          },
        ]);
      },
      async reverse(lat, lng, locale) {
        const spelled = {
          de: ["Sendlinger Straße 10, 80331 München, Bayern", "München"],
          en: ["Sendlinger Straße 10, 80331 Munich, Bavaria, Germany", "Munich"],
          "zh-CN": ["Sendlinger Straße 10, 80331 慕尼黑, 巴伐利亚州, 德国", "慕尼黑"],
          id: ["Sendlinger Straße 10, 80331 Munich, Bavaria, Jerman", "Munich"],
        }[locale];
        return ok({
          shortLabel: spelled[0]!,
          formatted: spelled[0]!,
          city: spelled[1]!,
          displayName: "Sendlinger Str. 10, Altstadt, Munich, Germany",
          lat,
          lng,
        });
      },
    };

    built = createApp({ config, db, geocodingPort: mockGeo, logger });

    const authStore = new SqliteAuthStore(db);
    const hostUser = authStore.upsertUserFromSso({
      ssoSub: "host-sub",
      username: "host_user",
      displayName: "Host Tommy",
      email: "host@example.com",
      roleIfNewOrWhitelisted: "host",
      isWhitelistedHost: true,
      preferredLocale: "zh-CN",
    });
    const guestUser = authStore.upsertUserFromSso({
      ssoSub: "guest-sub",
      username: "lina_de",
      displayName: "Lina",
      email: "lina@example.com",
      roleIfNewOrWhitelisted: "guest",
      isWhitelistedHost: false,
      preferredLocale: "de",
    });

    const hostSession = authStore.createSession(hostUser.id, 3600);
    const guestSession = authStore.createSession(guestUser.id, 3600);
    hostCookie = `${config.sessionCookieName}=${encodeURIComponent(signSessionId(hostSession.id, config.sessionSecret))}`;
    guestCookie = `${config.sessionCookieName}=${encodeURIComponent(signSessionId(guestSession.id, config.sessionSecret))}`;
  });

  afterEach(async () => {
    await built.lifecycle.shutdown("TEST");
  });

  it("supports OSM autocomplete/reverse geocoding for hosts, saves coordinates on invitation, and enforces SSO RSVP", async () => {
    // 1. Host searches OSM fuzzy address
    const geoSearchRes = await built.fastify.inject({
      method: "GET",
      url: "/api/invitations/geo/search?q=Marien&lang=de",
      headers: { cookie: hostCookie },
    });
    expect(geoSearchRes.statusCode).toBe(200);
    expect(geoSearchRes.json().data.places[0].lat).toBeCloseTo(48.137154, 5);

    // Guest is forbidden from host geo endpoints
    const guestGeoDenied = await built.fastify.inject({
      method: "GET",
      url: "/api/invitations/geo/reverse?lat=48.137&lng=11.576&lang=de",
      headers: { cookie: guestCookie },
    });
    expect(guestGeoDenied.statusCode).toBe(403);

    // Invalid coordinates return 400
    const badCoords = await built.fastify.inject({
      method: "GET",
      url: "/api/invitations/geo/reverse?lat=999&lng=11.576&lang=de",
      headers: { cookie: hostCookie },
    });
    expect(badCoords.statusCode).toBe(400);

    // Host reverse geocodes map click
    const reverseRes = await built.fastify.inject({
      method: "GET",
      url: "/api/invitations/geo/reverse?lat=48.135&lng=11.573&lang=en",
      headers: { cookie: hostCookie },
    });
    expect(reverseRes.statusCode).toBe(200);
    expect(reverseRes.json().data.place.formatted).toBe("Sendlinger Straße 10, 80331 Munich, Bavaria, Germany");

    // 2. Host creates invitation with OSM coordinates
    const createRes = await built.fastify.inject({
      method: "POST",
      url: "/api/invitations",
      headers: { cookie: hostCookie },
      payload: {
        eventTitle: {
          en: "Tommy's Party",
          "zh-CN": "Tommy 的生日派对",
          de: "Tommys Party",
          id: "Pesta Tommy",
        },
        eventTimeUtc: "2026-12-05T19:00:00.000Z",
        location: "Sendlinger Str. 10, Munich",
        locationLat: 48.135,
        locationLng: 11.573,
        locationDisplayName: "Sendlinger Str. 10, Altstadt, Munich, Germany",
        locationCity: "Munich",
        localizeAddress: true,
        localizeCity: true,
        welcomeMessage: {
          en: "Join us!",
          "zh-CN": "一起来玩！",
          de: "Komm vorbei!",
          id: "Ayo gabung!",
        },
        customNoteHtml:
          '<p>Bring a <strong>big smile</strong>!<script>alert(1)</script><img src="x" onerror="steal()" /><ul><li>Cake at 21:00</li></ul></p>',
      },
    });
    expect(createRes.statusCode).toBe(201);
    const inviteCode = createRes.json().data.invitation.code as string;
    expect(createRes.json().data.shareUrl).toBe(`http://127.0.0.1:3000/invite/${inviteCode}`);

    // 3. Anonymous visitors learn the city only; the note is sanitized
    const publicRes = await built.fastify.inject({
      method: "GET",
      url: `/api/invitations/${inviteCode}`,
    });
    expect(publicRes.statusCode).toBe(200);
    expect(publicRes.json().data.view.locationCity).toBe("Munich");
    expect(publicRes.json().data.view.address).toBeNull();
    expect(publicRes.body).not.toMatch(/Sendlinger|Altstadt|48\.135|11\.573/);
    const signedIn = await built.fastify.inject({
      method: "GET",
      url: `/api/invitations/${inviteCode}`,
      headers: { cookie: guestCookie },
    });
    // Everyone reads the address in their own language, written the way Germany writes it.
    const inGerman = await built.fastify.inject({
      method: "GET",
      url: `/api/invitations/${inviteCode}?lang=de`,
      headers: { cookie: guestCookie },
    });
    expect(inGerman.json().data.view.address).toEqual({
      location: "Sendlinger Straße 10, 80331 München, Bayern",
      lat: 48.135,
      lng: 11.573,
      displayName: null,
    });
    expect(inGerman.json().data.view.locationCity).toBe("München");
    expect(signedIn.json().data.view.address.location).toBe(
      "Sendlinger Straße 10, 80331 Munich, Bavaria, Germany"
    );
    const inChinese = await built.fastify.inject({
      method: "GET",
      url: `/api/invitations/${inviteCode}?lang=zh-CN`,
    });
    expect(inChinese.json().data.view.locationCity).toBe("慕尼黑");
    // A forged cookie is not a sign-in.
    const forged = await built.fastify.inject({
      method: "GET",
      url: `/api/invitations/${inviteCode}`,
      headers: { cookie: "owo_party_session=forged.value" },
    });
    expect(forged.json().data.view.address).toBeNull();
    expect(publicRes.json().data.view.customNoteHtml).toContain("<strong>big smile</strong>");
    expect(publicRes.json().data.view.customNoteHtml).toContain("<ul><li>Cake at 21:00</li></ul>");
    expect(publicRes.json().data.view.customNoteHtml).not.toContain("<script");
    expect(publicRes.json().data.view.customNoteHtml).not.toContain("onerror");
    expect(publicRes.json().data.myRsvp).toBeNull();

    // 4. Unauthenticated RSVP submission MUST be rejected with 401
    const unauthRsvp = await built.fastify.inject({
      method: "POST",
      url: `/api/invitations/${inviteCode}/rsvp`,
      payload: {
        status: "attending",
        preferredLocale: "de",
        dietaryNote: "",
        wishMessage: "Alles Gute!",
      },
    });
    expect(unauthRsvp.statusCode).toBe(401);

    // 5. Authenticated guest submits RSVP and updates idempotently
    const rsvp1 = await built.fastify.inject({
      method: "POST",
      url: `/api/invitations/${inviteCode}/rsvp`,
      headers: { cookie: guestCookie },
      payload: {
        status: "maybe",
        preferredLocale: "de",
        dietaryNote: "Vegetarian",
        wishMessage: "Bis bald!",
      },
    });
    expect(rsvp1.statusCode).toBe(200);

    const rsvp2 = await built.fastify.inject({
      method: "POST",
      url: `/api/invitations/${inviteCode}/rsvp`,
      headers: { cookie: guestCookie },
      payload: {
        status: "attending",
        preferredLocale: "de",
        dietaryNote: "Vegetarian",
        wishMessage: "Alles Gute zum Geburtstag!",
      },
    });
    expect(rsvp2.statusCode).toBe(200);
    expect(rsvp2.json().data.rsvp.status).toBe("attending");

    const hostList = await built.fastify.inject({
      method: "GET",
      url: "/api/invitations",
      headers: { cookie: hostCookie },
    });
    expect(hostList.statusCode).toBe(200);
    const items = hostList.json().data.items as Array<{
      invitation: { id: string };
      rsvps: Array<{ wishMessage: string }>;
      summary: { attending: number };
    }>;
    expect(items[0]?.rsvps).toHaveLength(1);
    expect(items[0]?.summary.attending).toBe(1);

    // 6. Guest cannot delete invitation (403); Host deletes and public lookup returns 404
    const invitationId = items[0]!.invitation.id;
    const guestDeleteDenied = await built.fastify.inject({
      method: "DELETE",
      url: `/api/invitations/${invitationId}`,
      headers: { cookie: guestCookie },
    });
    expect(guestDeleteDenied.statusCode).toBe(403);

    const hostDeleteOk = await built.fastify.inject({
      method: "DELETE",
      url: `/api/invitations/${invitationId}`,
      headers: { cookie: hostCookie },
    });
    expect(hostDeleteOk.statusCode).toBe(200);
    expect(hostDeleteOk.json().data.deletedId).toBe(invitationId);

    const afterDeletePublic = await built.fastify.inject({
      method: "GET",
      url: `/api/invitations/${inviteCode}`,
    });
    expect(afterDeletePublic.statusCode).toBe(404);
  });
});
