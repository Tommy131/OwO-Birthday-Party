import { describe, expect, it } from "vitest";
import {
  computeS256CodeChallenge,
  generateCodeVerifier,
  verifyCodeChallenge,
} from "../../../server/features/auth/domain/pkce.js";
import {
  parseCookieHeader,
  serializeCookie,
  signSessionId,
  verifySignedSessionId,
} from "../../../server/framework/httpCookies.js";

describe("FR-1 PKCE & Signed Session Cookie", () => {
  it("generates S256 PKCE verifier and verifies matching challenge", () => {
    const verifier = generateCodeVerifier();
    const challenge = computeS256CodeChallenge(verifier);

    expect(verifier.length).toBeGreaterThanOrEqual(43);
    expect(challenge).not.toBe(verifier);
    expect(verifyCodeChallenge(verifier, challenge)).toBe(true);
    expect(verifyCodeChallenge(`${verifier}tampered`, challenge)).toBe(false);
    expect(verifyCodeChallenge("", challenge)).toBe(false);
  });

  it("signs session ID with HMAC and rejects tampered or malformed cookies", () => {
    const secret = "test-session-secret-with-at-least-32-chars";
    const signed = signSessionId("sess-12345", secret);

    expect(verifySignedSessionId(signed, secret)).toBe("sess-12345");
    expect(verifySignedSessionId(`${signed}x`, secret)).toBeNull();
    expect(verifySignedSessionId("sess-12345.invalidsig", secret)).toBeNull();
    expect(verifySignedSessionId("no-dot-separator", secret)).toBeNull();
    expect(verifySignedSessionId(undefined, secret)).toBeNull();
  });

  it("serializes HttpOnly SameSite=Lax cookies and parses Cookie header", () => {
    const header = serializeCookie("owo_party_session", "abc.123", {
      maxAgeSeconds: 3600,
      httpOnly: true,
      sameSite: "Lax",
      secure: true,
    });
    expect(header).toContain("owo_party_session=abc.123");
    expect(header).toContain("HttpOnly");
    expect(header).toContain("SameSite=Lax");
    expect(header).toContain("Secure");

    const parsed = parseCookieHeader("foo=bar; owo_party_session=abc.123; empty=");
    expect(parsed.foo).toBe("bar");
    expect(parsed.owo_party_session).toBe("abc.123");
  });
});
