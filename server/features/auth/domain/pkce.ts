import { createHash, randomBytes } from "node:crypto";

export function generateRandomToken(byteLength = 32): string {
  return randomBytes(byteLength).toString("base64url");
}

export function generateCodeVerifier(): string {
  return randomBytes(48).toString("base64url");
}

export function computeS256CodeChallenge(codeVerifier: string): string {
  return createHash("sha256").update(codeVerifier, "ascii").digest("base64url");
}

export function verifyCodeChallenge(codeVerifier: string, expectedChallenge: string): boolean {
  if (!codeVerifier || !expectedChallenge) {
    return false;
  }
  return computeS256CodeChallenge(codeVerifier) === expectedChallenge;
}
