import { generateKeyPairSync, sign } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp, type BuiltApp } from "../../../server/app.js";
import type { OidcAuthPort, OidcJwk } from "../../../server/features/auth/domain/types.js";
import { loadConfig } from "../../../server/framework/config.js";
import { openDatabase } from "../../../server/framework/database.js";
import { createLogger } from "../../../server/framework/logger.js";

function createTestRsaIssuer() {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = publicKey.export({ format: "jwk" }) as OidcJwk;
  jwk.kid = "test-key-1";
  jwk.use = "sig";
  jwk.alg = "RS256";

  const signIdToken = (claims: Record<string, unknown>) => {
    const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT", kid: "test-key-1" })).toString(
      "base64url"
    );
    const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
    const sig = sign("RSA-SHA256", Buffer.from(`${header}.${payload}`, "ascii"), privateKey).toString(
      "base64url"
    );
    return `${header}.${payload}.${sig}`;
  };

  return { jwk, signIdToken };
}

describe("FR-1 OIDC BFF Flow, Replay Protection & RBAC Integration", () => {
  let built: BuiltApp;
  let nextClaims: { sub: string; username: string; name: string } = {
    sub: "sub-host-1",
    username: "agent",
    name: "Tommy Host",
  };

  beforeEach(() => {
    const { jwk, signIdToken } = createTestRsaIssuer();
    const logger = createLogger("test-oidc");
    const config = loadConfig(
      {
        nodeEnv: "test",
        oidcIssuerUrl: "https://sso.owoserver.com/tenants/master",
        oidcClientId: "test-client",
        oidcClientSecret: "test-secret",
        oidcRedirectUri: "http://127.0.0.1:3000/oidc/callback",
        hostSsoUsernames: ["agent"],
        sessionSecret: "0123456789abcdef0123456789abcdef",
      },
      logger,
      {}
    );

    const nonceByCode = new Map<string, string>();
    const mockOidc: OidcAuthPort = {
      async getDiscovery() {
        return {
          issuer: config.oidcIssuerUrl,
          authorization_endpoint: "https://sso.owoserver.com/tenants/master/authorize",
          token_endpoint: "https://sso.owoserver.com/tenants/master/token",
          jwks_uri: "https://sso.owoserver.com/tenants/master/jwks.json",
          end_session_endpoint: "https://sso.owoserver.com/tenants/master/logout",
        };
      },
      async getJwks() {
        return [jwk];
      },
      async exchangeCode({ code }) {
        const nonce = nonceByCode.get(code) ?? "missing";
        return {
          access_token: "mock-access",
          id_token: signIdToken({
            iss: config.oidcIssuerUrl,
            sub: nextClaims.sub,
            aud: config.oidcClientId,
            exp: Math.floor(Date.now() / 1000) + 300,
            nonce,
            preferred_username: nextClaims.username,
            name: nextClaims.name,
            email: `${nextClaims.username}@example.com`,
          }),
        };
      },
      async fetchUserInfo() {
        return { sub: nextClaims.sub, preferred_username: nextClaims.username, name: nextClaims.name };
      },
    };

    // Wrap db to capture nonce issued during /api/auth/login
    const db = openDatabase(":memory:");
    built = createApp({ config, db, oidcPort: mockOidc, logger });
    (built as unknown as { __bindNonce: (code: string, nonce: string) => void }).__bindNonce = (
      code,
      nonce
    ) => nonceByCode.set(code, nonce);
  });

  afterEach(async () => {
    await built.lifecycle.shutdown("TEST");
  });

  it("completes login -> callback -> HttpOnly session -> RBAC check -> logout & blocks state replay", async () => {
    // 1. Start login as host ('agent')
    nextClaims = { sub: "sub-host-1", username: "agent", name: "Tommy Host" };
    const loginRes = await built.fastify.inject({
      method: "GET",
      url: "/api/auth/login?lang=zh-CN&returnTo=/",
    });
    expect(loginRes.statusCode).toBe(302);
    const authUrl = new URL(loginRes.headers.location!);
    const state = authUrl.searchParams.get("state")!;
    const nonce = authUrl.searchParams.get("nonce")!;
    expect(authUrl.searchParams.get("code_challenge_method")).toBe("S256");

    (built as unknown as { __bindNonce: (code: string, nonce: string) => void }).__bindNonce(
      "code-host",
      nonce
    );

    // 2. Reject mismatched state
    const badStateRes = await built.fastify.inject({
      method: "GET",
      url: "/oidc/callback?code=code-host&state=wrong-state",
    });
    expect(badStateRes.statusCode).toBe(401);

    // 3. Valid callback sets HttpOnly cookie
    const cbRes = await built.fastify.inject({
      method: "GET",
      url: `/oidc/callback?code=code-host&state=${encodeURIComponent(state)}`,
    });
    expect(cbRes.statusCode).toBe(302);
    const setCookie = cbRes.headers["set-cookie"] as string;
    expect(setCookie).toContain("HttpOnly");
    const cookiePair = setCookie.split(";")[0]!;

    // 4. Replay of same state MUST fail
    const replayRes = await built.fastify.inject({
      method: "GET",
      url: `/oidc/callback?code=code-host&state=${encodeURIComponent(state)}`,
    });
    expect(replayRes.statusCode).toBe(401);

    // 5. Host session verified via /api/auth/me
    const meRes = await built.fastify.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { cookie: cookiePair },
    });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json().data.user.role).toBe("host");

    // 6. Second user is guest and gets 403 on host-only endpoints
    nextClaims = { sub: "sub-guest-1", username: "hans_friend", name: "Hans" };
    const guestLogin = await built.fastify.inject({ method: "GET", url: "/api/auth/login?lang=de" });
    const guestUrl = new URL(guestLogin.headers.location!);
    (built as unknown as { __bindNonce: (code: string, nonce: string) => void }).__bindNonce(
      "code-guest",
      guestUrl.searchParams.get("nonce")!
    );
    const guestCb = await built.fastify.inject({
      method: "GET",
      url: `/oidc/callback?code=code-guest&state=${encodeURIComponent(guestUrl.searchParams.get("state")!)}`,
    });
    const guestCookie = (guestCb.headers["set-cookie"] as string).split(";")[0]!;

    const forbiddenCreateRoom = await built.fastify.inject({
      method: "POST",
      url: "/api/rooms",
      headers: { cookie: guestCookie },
      payload: { name: "Unauthorized Room" },
    });
    expect(forbiddenCreateRoom.statusCode).toBe(403);

    // 7. Logout invalidates session
    await built.fastify.inject({
      method: "POST",
      url: "/api/auth/logout",
      headers: { cookie: cookiePair },
    });
    const afterLogoutMe = await built.fastify.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { cookie: cookiePair },
    });
    expect(afterLogoutMe.json().data.authenticated).toBe(false);
  });
});
