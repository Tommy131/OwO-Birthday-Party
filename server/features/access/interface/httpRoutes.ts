import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import type { AuthMiddleware } from "../../auth/interface/httpRoutes.js";
import type { AccessService } from "../application/accessService.js";

const WALL_PATH = /^\/api\/rooms\/[^/]+\/(photos|danmu)(\/|$)|^\/api\/media\//;
const GAME_PATH = /^\/api\/rooms\/[^/]+\/game(\/|$)/;

function forbid(reply: FastifyReply, messageKey: string, message: string) {
  return reply.code(403).send({ ok: false, error: { code: "FORBIDDEN", messageKey, message } });
}

/**
 * Registered before any route: the photo wall and the games only answer during the party,
 * and the shared-screen view of a match only to those who may run the screen.
 */
export function registerAccessGuard(
  app: FastifyInstance,
  access: AccessService,
  auth: AuthMiddleware
): void {
  app.addHook("onRequest", async (request, reply) => {
    const path = request.url.split("?")[0] ?? "";
    const wall = WALL_PATH.test(path);
    const game = GAME_PATH.test(path);
    if (!wall && !game) return;
    // No session: the route's own authentication answers.
    const user = auth.resolveUserFromCookieHeader(request.headers.cookie);
    if (!user || user.role === "host") return;

    const audience = (request.query as { audience?: string } | undefined)?.audience === "1";
    // The television only watches: no seats, no cards, no uploads, no wishes.
    if (access.isScreen(user) && (request.method !== "GET" || (game && !audience))) {
      return forbid(reply, "access.screenReadOnly", "The shared screen can only watch");
    }

    if (game && audience) {
      if (!access.canUseTv(user)) {
        return forbid(reply, "access.tvForbidden", "The shared screen is not open to you");
      }
      return;
    }
    // The screen's operators also feed it with photos and wishes outside the party hours.
    if (wall && access.canUseTv(user)) return;
    if (!access.canUsePartySpaces(user)) {
      return forbid(reply, "access.partyClosed", "This part of the party is not open right now");
    }
  });
}

const tvUsersSchema = z.object({ userIds: z.array(z.string().min(1).max(100)).max(200) });

export function registerAccessRoutes(
  app: FastifyInstance,
  access: AccessService,
  auth: AuthMiddleware
): void {
  app.get("/api/access", { preHandler: auth.requireAuth }, async (request, reply) =>
    reply.code(200).send({ ok: true, data: access.summaryFor(request.authUser!) })
  );

  app.get("/api/access/tv-users", { preHandler: auth.requireHost }, async (_request, reply) =>
    reply.code(200).send({ ok: true, data: { users: access.listTvUsers() } })
  );

  app.put("/api/access/tv-users", { preHandler: auth.requireHost }, async (request, reply) => {
    const parsed = tvUsersSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          messageKey: "common.errorGeneric",
          message: "Invalid user list",
        },
      });
    }
    return reply.code(200).send({ ok: true, data: { users: access.setTvUsers(parsed.data.userIds) } });
  });
}
