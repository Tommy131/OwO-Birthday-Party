import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AuthMiddleware } from "../../auth/interface/httpRoutes.js";
import type { SpotifyJukeboxService } from "../application/spotifyJukeboxService.js";

const enqueueSchema = z.object({
  url: z.string().trim().min(1).max(400),
  title: z.string().trim().max(140).optional(),
  artist: z.string().trim().max(120).optional(),
  note: z.string().trim().max(160).optional(),
});

const sessionSchema = z.object({
  url: z.string().trim().min(1).max(400),
  label: z.string().trim().max(120).optional(),
});

export function registerSpotifyJukeboxRoutes(
  app: FastifyInstance,
  service: SpotifyJukeboxService,
  auth: AuthMiddleware
): void {
  app.get("/api/rooms/:code/spotify/queue", { preHandler: auth.requireAuth }, async (request, reply) => {
    const { code } = request.params as { code: string };
    const res = service.listQueue(request.authUser!, code);
    if (!res.ok) return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
    return reply.code(200).send({ ok: true, data: res.data });
  });

  app.put("/api/rooms/:code/spotify/session", { preHandler: auth.requireAuth }, async (request, reply) => {
    const { code } = request.params as { code: string };
    const parsed = sessionSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          messageKey: "spotify.invalidUrl",
          message: "Invalid Spotify session link",
        },
      });
    }
    const res = await service.bindSession(request.authUser!, code, parsed.data);
    if (!res.ok) return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
    return reply.code(200).send({ ok: true, data: res.data });
  });

  app.delete("/api/rooms/:code/spotify/session", { preHandler: auth.requireAuth }, async (request, reply) => {
    const { code } = request.params as { code: string };
    const res = service.clearSession(request.authUser!, code);
    if (!res.ok) return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
    return reply.code(200).send({ ok: true, data: res.data });
  });

  app.post("/api/rooms/:code/spotify/queue", { preHandler: auth.requireAuth }, async (request, reply) => {
    const { code } = request.params as { code: string };
    const parsed = enqueueSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          messageKey: "spotify.invalidUrl",
          message: "Invalid Spotify queue submission",
        },
      });
    }
    const res = await service.enqueueTrack(request.authUser!, code, parsed.data);
    if (!res.ok) return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
    return reply.code(201).send({ ok: true, data: res.data });
  });

  app.post(
    "/api/rooms/:code/spotify/queue/:itemId/vote",
    { preHandler: auth.requireAuth },
    async (request, reply) => {
      const { code, itemId } = request.params as { code: string; itemId: string };
      const res = service.toggleVote(request.authUser!, code, itemId);
      if (!res.ok) return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
      return reply.code(200).send({ ok: true, data: res.data });
    }
  );

  app.delete(
    "/api/rooms/:code/spotify/queue/:itemId",
    { preHandler: auth.requireAuth },
    async (request, reply) => {
      const { code, itemId } = request.params as { code: string; itemId: string };
      const res = service.removeTrack(request.authUser!, code, itemId);
      if (!res.ok) return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
      return reply.code(200).send({ ok: true, data: res.data });
    }
  );
}
