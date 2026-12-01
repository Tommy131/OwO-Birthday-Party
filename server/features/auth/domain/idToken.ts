import { createPublicKey, verify, type JsonWebKey } from "node:crypto";
import { appError, err, ok, type Result } from "../../../framework/result.js";
import type { OidcJwk } from "./types.js";

export interface IdTokenClaims {
  iss: string;
  sub: string;
  aud: string | string[];
  exp: number;
  iat?: number | undefined;
  nonce?: string | undefined;
  preferred_username?: string | undefined;
  name?: string | undefined;
  email?: string | undefined;
  picture?: string | undefined;
}

/** Only plain https pictures are kept; anything else would let a provider inject odd URLs. */
export function sanitizeAvatarUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 500) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && !url.username && !url.password ? url.toString() : null;
  } catch {
    return null;
  }
}

interface JwtHeader {
  alg?: string;
  kid?: string;
  typ?: string;
}

function decodeBase64UrlJson<T>(segment: string): Result<T> {
  try {
    const raw = Buffer.from(segment, "base64url").toString("utf8");
    return ok(JSON.parse(raw) as T);
  } catch {
    return err(appError("OIDC_ERROR", "auth.invalidIdToken", "Invalid JWT segment encoding", 401));
  }
}

export function verifySignedIdToken(params: {
  idToken: string;
  jwks: OidcJwk[];
  expectedIssuer: string;
  expectedClientId: string;
  expectedNonce: string;
  nowEpochSeconds?: number;
}): Result<IdTokenClaims> {
  const parts = params.idToken.split(".");
  if (parts.length !== 3) {
    return err(appError("OIDC_ERROR", "auth.invalidIdToken", "Malformed ID Token", 401));
  }
  const [headerSeg, payloadSeg, sigSeg] = parts;
  if (!headerSeg || !payloadSeg || !sigSeg) {
    return err(appError("OIDC_ERROR", "auth.invalidIdToken", "Incomplete ID Token", 401));
  }

  const headerRes = decodeBase64UrlJson<JwtHeader>(headerSeg);
  if (!headerRes.ok) {
    return headerRes;
  }
  const payloadRes = decodeBase64UrlJson<IdTokenClaims>(payloadSeg);
  if (!payloadRes.ok) {
    return payloadRes;
  }

  const header = headerRes.data;
  const claims = payloadRes.data;

  if (header.alg !== "RS256" && header.alg !== "ES256") {
    return err(
      appError("OIDC_ERROR", "auth.unsupportedAlg", `Unsupported ID Token alg: ${header.alg ?? "none"}`, 401)
    );
  }

  const candidateKeys = params.jwks.filter((k) => {
    if (header.kid && k.kid && k.kid !== header.kid) {
      return false;
    }
    if (header.alg === "RS256") {
      return k.kty === "RSA";
    }
    return k.kty === "EC";
  });

  if (candidateKeys.length === 0) {
    return err(appError("OIDC_ERROR", "auth.missingJwk", "No matching JWK found for ID Token", 401));
  }

  const signingInput = Buffer.from(`${headerSeg}.${payloadSeg}`, "ascii");
  const signature = Buffer.from(sigSeg, "base64url");

  let verified = false;
  for (const jwk of candidateKeys) {
    try {
      const publicKey = createPublicKey({ key: jwk as JsonWebKey, format: "jwk" });
      if (header.alg === "RS256") {
        verified = verify("RSA-SHA256", signingInput, publicKey, signature);
      } else {
        verified = verify(
          "SHA256",
          signingInput,
          { key: publicKey, dsaEncoding: "ieee-p1363" },
          signature
        );
      }
      if (verified) {
        break;
      }
    } catch {
      // try next matching key
    }
  }

  if (!verified) {
    return err(appError("OIDC_ERROR", "auth.invalidSignature", "ID Token signature verification failed", 401));
  }

  const normalizedIssuer = params.expectedIssuer.replace(/\/+$/, "");
  const tokenIssuer = (claims.iss ?? "").replace(/\/+$/, "");
  if (tokenIssuer !== normalizedIssuer) {
    return err(appError("OIDC_ERROR", "auth.issuerMismatch", "ID Token issuer mismatch", 401));
  }

  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiences.includes(params.expectedClientId)) {
    return err(appError("OIDC_ERROR", "auth.audienceMismatch", "ID Token audience mismatch", 401));
  }

  const now = params.nowEpochSeconds ?? Math.floor(Date.now() / 1000);
  if (typeof claims.exp !== "number" || claims.exp <= now - 30) {
    return err(appError("OIDC_ERROR", "auth.tokenExpired", "ID Token has expired", 401));
  }

  if (!claims.nonce || claims.nonce !== params.expectedNonce) {
    return err(appError("OIDC_ERROR", "auth.nonceMismatch", "ID Token nonce mismatch", 401));
  }

  if (!claims.sub) {
    return err(appError("OIDC_ERROR", "auth.missingSubject", "ID Token missing sub claim", 401));
  }

  return ok(claims);
}
