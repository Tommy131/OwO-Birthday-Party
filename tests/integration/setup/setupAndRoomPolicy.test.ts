import { generateKeyPairSync, sign } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { createApp, type BuiltApp } from "../../../server/app.js";
import type { OidcAuthPort, OidcJwk } from "../../../server/features/auth/domain/types.js";
import { loadConfig } from "../../../server/framework/config.js";
import { openDatabase } from "../../../server/framework/database.js";
import { createLogger } from "../../../server/framework/logger.js";

function createHarness(hostSsoUsernames: string[] = ["whitelisted_friend"]) {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = publicKey.export({ format: "jwk" }) as OidcJwk;
  jwk.kid = "setup-key-1";
  jwk.use = "sig";
  jwk.alg = "RS256";

  const nonceByCode = new Map<string, string>();
  const claimByCode = new Map<string, { sub: string; username: string; name: string }>();

  const logger = createLogger("test-setup");
  const config = loadConfig(
    {
      nodeEnv: "test",
      oidcIssuerUrl: "https://sso.example.com/tenants/master",
      oidcClientId: "test-setup-client",
      oidcClientSecret: "test-setup-secret",
      oidcRedirectUri: "http://127.0.0.1:3000/oidc/callback",
      hostSsoUsernames,
      sessionSecret: "0123456789abcdef0123456789abcdef",
    },
    logger,
    {}
  );

  const mockOidc: OidcAuthPort = {
    async getDiscovery() {
      return {
        issuer: config.oidcIssuerUrl,
        authorization_endpoint: "https://sso.example.com/tenants/master/authorize",
        token_endpoint: "https://sso.example.com/tenants/master/token",
        jwks_uri: "https://sso.example.com/tenants/master/jwks.json",
      };
    },
    async getJwks() {
      return [jwk];
    },
    async exchangeCode({ code }) {
      const nonce = nonceByCode.get(code) ?? "missing";
      const claim = claimByCode.get(code) ?? { sub: "sub", username: "user", name: "User" };
      const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT", kid: "setup-key-1" })).toString(
        "base64url"
      );
      const payload = Buffer.from(
        JSON.stringify({
          iss: config.oidcIssuerUrl,
          sub: claim.sub,
          aud: config.oidcClientId,
          exp: Math.floor(Date.now() / 1000) + 300,
          nonce,
          preferred_username: claim.username,
          name: claim.name,
        })
      ).toString("base64url");
      const sig = sign("RSA-SHA256", Buffer.from(`${header}.${payload}`, "ascii"), privateKey).toString(
        "base64url"
      );
      return { access_token: "acc", id_token: `${header}.${payload}.${sig}` };
    },
    async fetchUserInfo() {
      return { sub: "unused" };
    },
  };

  const db = openDatabase(":memory:");
  const built = createApp({ config, db, oidcPort: mockOidc, logger });

  const loginUser = async (sub: string, username: string, name: string): Promise<string> => {
    const loginRes = await built.fastify.inject({ method: "GET", url: "/api/auth/login" });
    const url = new URL(loginRes.headers.location!);
    const state = url.searchParams.get("state")!;
    const nonce = url.searchParams.get("nonce")!;
    const code = `code-${sub}-${Math.random()}`;
    nonceByCode.set(code, nonce);
    claimByCode.set(code, { sub, username, name });

    const cbRes = await built.fastify.inject({
      method: "GET",
      url: `/oidc/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`,
    });
    return (cbRes.headers["set-cookie"] as string).split(";")[0]!;
  };

  return { built, loginUser };
}

describe("FR-9 Initial Setup Wizard, First-User-Only Admin & Room Creation Policy", () => {
  let activeApp: BuiltApp | null = null;

  afterEach(async () => {
    if (activeApp) {
      await activeApp.lifecycle.shutdown("TEST");
      activeApp = null;
    }
  });

  it("allows one-time initial setup before any user registers, locks afterward, and enforces room policy", async () => {
    const { built, loginUser } = createHarness(["whitelisted_friend"]);
    activeApp = built;

    // 1. Initial status is incomplete
    const status0 = await built.fastify.inject({ method: "GET", url: "/api/setup/status" });
    expect(status0.statusCode).toBe(200);
    expect(status0.json().data.setupCompleted).toBe(false);
    expect(status0.json().data.firstUserOnlyAdmin).toBe(true);
    expect(status0.json().data.roomCreationPolicy).toBe("admin_only");

    // 2. First-time deployer configures firstUserOnlyAdmin=true & roomCreationPolicy=admin_only
    const setupRes = await built.fastify.inject({
      method: "POST",
      url: "/api/setup/complete",
      payload: { firstUserOnlyAdmin: true, roomCreationPolicy: "admin_only" },
    });
    expect(setupRes.statusCode).toBe(200);
    expect(setupRes.json().data.setupCompleted).toBe(true);

    // 3. Subsequent anonymous setup mutation MUST be rejected (403)
    const repeatSetup = await built.fastify.inject({
      method: "POST",
      url: "/api/setup/complete",
      payload: { firstUserOnlyAdmin: false, roomCreationPolicy: "all_members" },
    });
    expect(repeatSetup.statusCode).toBe(403);

    // 4. First user becomes host; second user (even in HOST_SSO_USERNAMES) stays guest because firstUserOnlyAdmin=true
    const hostCookie = await loginUser("sub-1", "first_host", "First Host");
    const guestCookie = await loginUser("sub-2", "whitelisted_friend", "Second User");

    const meHost = await built.fastify.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { cookie: hostCookie },
    });
    const meGuest = await built.fastify.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { cookie: guestCookie },
    });
    expect(meHost.json().data.user.role).toBe("host");
    expect(meGuest.json().data.user.role).toBe("guest");

    // 5. Under admin_only policy, guest cannot open a room (403)
    const guestRoomDenied = await built.fastify.inject({
      method: "POST",
      url: "/api/rooms",
      headers: { cookie: guestCookie },
      payload: { name: "Guest Room" },
    });
    expect(guestRoomDenied.statusCode).toBe(403);

    // 6. Guest cannot update settings (403), Host switches policy to all_members (200)
    const guestPatchDenied = await built.fastify.inject({
      method: "PATCH",
      url: "/api/setup/settings",
      headers: { cookie: guestCookie },
      payload: { firstUserOnlyAdmin: true, roomCreationPolicy: "all_members" },
    });
    expect(guestPatchDenied.statusCode).toBe(403);

    const hostPatchOk = await built.fastify.inject({
      method: "PATCH",
      url: "/api/setup/settings",
      headers: { cookie: hostCookie },
      payload: { firstUserOnlyAdmin: true, roomCreationPolicy: "all_members" },
    });
    expect(hostPatchOk.statusCode).toBe(200);

    // 7. Now guest CAN open a new party room (201)
    const guestRoomAllowed = await built.fastify.inject({
      method: "POST",
      url: "/api/rooms",
      headers: { cookie: guestCookie },
      payload: { name: "Friends Side Room" },
    });
    expect(guestRoomAllowed.statusCode).toBe(201);
  });

  it("grants host to whitelisted username when firstUserOnlyAdmin is set to false", async () => {
    const { built, loginUser } = createHarness(["cohost_user"]);
    activeApp = built;

    await built.fastify.inject({
      method: "POST",
      url: "/api/setup/complete",
      payload: { firstUserOnlyAdmin: false, roomCreationPolicy: "admin_only" },
    });

    await loginUser("sub-1", "first_host", "First Host");
    const cohostCookie = await loginUser("sub-2", "cohost_user", "Co-Host");

    const meCohost = await built.fastify.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { cookie: cohostCookie },
    });
    expect(meCohost.json().data.user.role).toBe("host");
  });
});
