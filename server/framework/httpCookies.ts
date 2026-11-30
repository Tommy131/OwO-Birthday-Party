import { createHmac, timingSafeEqual } from "node:crypto";

export function parseCookieHeader(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) {
    return result;
  }
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) {
      continue;
    }
    const name = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    try {
      result[name] = decodeURIComponent(rawVal);
    } catch {
      result[name] = rawVal;
    }
  }
  return result;
}

export function signSessionId(sessionId: string, secret: string): string {
  const sig = createHmac("sha256", secret).update(sessionId).digest("base64url");
  return `${sessionId}.${sig}`;
}

export function verifySignedSessionId(signedValue: string | undefined, secret: string): string | null {
  if (!signedValue) {
    return null;
  }
  const dotIdx = signedValue.lastIndexOf(".");
  if (dotIdx <= 0) {
    return null;
  }
  const sessionId = signedValue.slice(0, dotIdx);
  const sig = signedValue.slice(dotIdx + 1);
  if (!sessionId || !sig) {
    return null;
  }
  const expected = createHmac("sha256", secret).update(sessionId).digest("base64url");
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) {
    return null;
  }
  return timingSafeEqual(a, b) ? sessionId : null;
}

export interface CookieOptions {
  maxAgeSeconds?: number | undefined;
  httpOnly?: boolean | undefined;
  secure?: boolean | undefined;
  sameSite?: "Lax" | "Strict" | "None" | undefined;
  path?: string | undefined;
}

export function serializeCookie(name: string, value: string, opts: CookieOptions = {}): string {
  const segments = [`${name}=${encodeURIComponent(value)}`];
  segments.push(`Path=${opts.path ?? "/"}`);
  if (opts.maxAgeSeconds !== undefined) {
    segments.push(`Max-Age=${Math.max(0, Math.floor(opts.maxAgeSeconds))}`);
  }
  if (opts.httpOnly !== false) {
    segments.push("HttpOnly");
  }
  segments.push(`SameSite=${opts.sameSite ?? "Lax"}`);
  if (opts.secure) {
    segments.push("Secure");
  }
  return segments.join("; ");
}
