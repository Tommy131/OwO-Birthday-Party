import fs from "node:fs";
import os from "node:os";
import path from "node:path";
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
  let staticDir: string;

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

    staticDir = fs.mkdtempSync(path.join(os.tmpdir(), "party-static-"));
    fs.writeFileSync(
      path.join(staticDir, "index.html"),
      "<!doctype html><html><head><title>OwO Birthday Party</title></head><body></body></html>"
    );
    built = createApp({ config, db, geocodingPort: mockGeo, logger, staticDir });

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
    // The host always sees the address; guests have to earn it (see the next test).
    const signedIn = await built.fastify.inject({
      method: "GET",
      url: `/api/invitations/${inviteCode}`,
      headers: { cookie: hostCookie },
    });
    // Everyone reads the address in their own language, written the way Germany writes it.
    const inGerman = await built.fastify.inject({
      method: "GET",
      url: `/api/invitations/${inviteCode}?lang=de`,
      headers: { cookie: hostCookie },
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
        participation: "games_only",
        preferredLocale: "de",
        dietaryNote: "Vegetarian",
        wishMessage: "Alles Gute zum Geburtstag!",
      },
    });
    expect(rsvp2.statusCode).toBe(200);
    expect(rsvp2.json().data.rsvp.status).toBe("attending");
    expect(rsvp2.json().data.rsvp.participation).toBe("games_only");
    // The dinner split is for the host only.
    expect(JSON.stringify(publicRes.json())).not.toContain("participation");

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
    expect(
      (items[0] as unknown as { participationSummary: unknown }).participationSummary
    ).toEqual({ dinner: 0, gamesOnly: 1 });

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

  it("gives link previews a card with the title, date and city but never the address", async () => {
    const created = await built.fastify.inject({
      method: "POST",
      url: "/api/invitations",
      headers: { cookie: hostCookie },
      payload: {
        eventTitle: {
          en: 'Mia "30" <Party>',
          "zh-CN": "米娅三十岁",
          de: "Mias 30. Geburtstag",
          id: "Ulang tahun Mia",
        },
        eventTimeUtc: "2026-12-05T19:00:00.000Z",
        location: "Secret Street 7, 85049 Ingolstadt",
        locationLat: 48.76,
        locationLng: 11.42,
        locationCity: "Ingolstadt",
        customNoteHtml: "<p>Bring <strong>cake</strong> &amp; a smile!</p><ul><li>Dress: casual</li></ul>",
      },
    });
    const code = created.json().data.invitation.code as string;

    const german = await built.fastify.inject({ method: "GET", url: `/invite/${code}?lang=de` });
    expect(german.statusCode).toBe(200);
    expect(german.headers["content-type"]).toContain("text/html");
    expect(german.body).toContain('<meta property="og:title" content="Mias 30. Geburtstag" />');
    expect(german.body).toContain("Samstag, 5. Dezember 2026");
    expect(german.body).toContain("Ingolstadt");
    expect(german.body).toContain("Bring cake &amp; a smile! Dress: casual");
    expect(german.body).toContain(`content="http://127.0.0.1:3000/og-invite.jpg"`);
    expect(german.body).toContain('content="http://127.0.0.1:3000/invite/' + code + '?lang=de"');
    expect(german.body).toContain('name="twitter:card" content="summary_large_image"');
    expect(german.body).not.toMatch(/Secret Street|85049|48\.76/);
    // The old generic title makes way for the invitation's.
    expect(german.body.match(/<title>/g)).toHaveLength(1);

    // Language falls back to what the crawler asks for, then English; quotes cannot break out.
    const chinese = await built.fastify.inject({
      method: "GET",
      url: `/invite/${code}`,
      headers: { "accept-language": "zh-CN,zh;q=0.9" },
    });
    expect(chinese.body).toContain("米娅三十岁");
    const english = await built.fastify.inject({ method: "GET", url: `/invite/${code}` });
    expect(english.body).toContain('content="Mia &quot;30&quot; &lt;Party&gt;"');

    // Unknown links get the plain page, not an error.
    const unknown = await built.fastify.inject({ method: "GET", url: "/invite/NOPE1234" });
    expect(unknown.statusCode).toBe(200);
    expect(unknown.body).not.toContain("og:title");
  });

  it("shows the street address only to confirmed guests, from midnight of the party day", async () => {
    const make = async (eventTimeUtc: string) => {
      const res = await built.fastify.inject({
        method: "POST",
        url: "/api/invitations",
        headers: { cookie: hostCookie },
        payload: {
          eventTitle: { en: "T", "zh-CN": "T", de: "T", id: "T" },
          eventTimeUtc,
          location: "Geheimweg 7, 85049 Ingolstadt",
          locationLat: 48.76,
          locationLng: 11.42,
          locationCity: "Ingolstadt",
        },
      });
      return res.json().data.invitation.code as string;
    };
    const view = async (code: string, cookie?: string) =>
      (
        await built.fastify.inject({
          method: "GET",
          url: `/api/invitations/${code}`,
          ...(cookie ? { headers: { cookie } } : {}),
        })
      ).json().data.view;
    const rsvp = (code: string, status: string) =>
      built.fastify.inject({
        method: "POST",
        url: `/api/invitations/${code}/rsvp`,
        headers: { cookie: guestCookie },
        payload: { status, preferredLocale: "de", dietaryNote: "", wishMessage: "" },
      });

    // Another day: even a confirmed guest only gets the city, and is told when to come back.
    const later = await make(new Date(Date.now() + 3 * 86_400_000).toISOString());
    expect((await view(later)).addressAccess).toBe("sign_in");
    let v = await view(later, guestCookie);
    expect(v).toMatchObject({ addressAccess: "confirm", address: null });
    await rsvp(later, "maybe");
    expect((await view(later, guestCookie)).addressAccess).toBe("confirm");
    await rsvp(later, "attending");
    v = await view(later, guestCookie);
    expect(v).toMatchObject({ addressAccess: "wait", address: null });
    expect(Date.parse(v.addressUnlockAt)).toBeGreaterThan(Date.now());
    expect(JSON.stringify(v)).not.toMatch(/Geheimweg|48\.76|11\.42/);
    // The host sees it at any time.
    expect((await view(later, hostCookie)).address.location).toContain("Geheimweg");

    // The party day itself: confirmed guests may read it, others still may not.
    const today = await make(new Date().toISOString());
    await rsvp(today, "declined");
    expect((await view(today, guestCookie)).address).toBeNull();
    await rsvp(today, "attending");
    v = await view(today, guestCookie);
    expect(v.addressAccess).toBe("visible");
    expect(v.address.location).toContain("Geheimweg");
    expect((await view(today)).address).toBeNull();
  });
});
