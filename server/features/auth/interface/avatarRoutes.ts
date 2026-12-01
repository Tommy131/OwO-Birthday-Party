import type { FastifyInstance } from "fastify";
import type { SqliteAuthStore } from "../infrastructure/sqliteAuthStore.js";
import type { AuthMiddleware } from "./httpRoutes.js";
import { upstreamAvatarUrl } from "../domain/avatar.js";

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 6000;
/** SVG is left out on purpose: only raster pictures are relayed. */
const ALLOWED_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);

export type AvatarFetch = (url: string, init: { signal: AbortSignal }) => Promise<Response>;

/**
 * Relays a member's SSO picture. Only addresses on the SSO host are ever fetched (never a URL a
 * user typed elsewhere), so this cannot be pointed at internal services.
 */
export function registerAvatarRoutes(
  app: FastifyInstance,
  authStore: SqliteAuthStore,
  auth: AuthMiddleware,
  issuerOrigin: string | null,
  fetchImpl: AvatarFetch = (url, init) => fetch(url, { ...init, redirect: "error" })
): void {
  app.get("/api/avatars/:userId", { preHandler: auth.requireAuth }, async (request, reply) => {
    const { userId } = request.params as { userId: string };
    const upstream = upstreamAvatarUrl(authStore.getAvatarSource(userId), issuerOrigin);
    if (!upstream) return reply.code(404).send();
    try {
      const res = await fetchImpl(upstream, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      const type = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
      if (!res.ok || !ALLOWED_TYPES.has(type)) return reply.code(404).send();
      const declared = Number(res.headers.get("content-length") ?? 0);
      if (declared > MAX_AVATAR_BYTES) return reply.code(404).send();
      const body = Buffer.from(await res.arrayBuffer());
      if (body.length === 0 || body.length > MAX_AVATAR_BYTES) return reply.code(404).send();
      return reply
        .header("Content-Type", type)
        .header("Cache-Control", "private, max-age=3600")
        .header("X-Content-Type-Options", "nosniff")
        .header("Content-Security-Policy", "default-src 'none'")
        .send(body);
    } catch {
      return reply.code(404).send();
    }
  });
}
