import type { FastifyInstance } from "fastify";
import type { AuthMiddleware } from "../../auth/interface/httpRoutes.js";
import type { ArtworkService } from "../application/artworkService.js";

export function registerArtworkRoutes(
  app: FastifyInstance,
  artworks: ArtworkService,
  auth: AuthMiddleware
): void {
  app.get("/api/rooms/:code/artworks", { preHandler: auth.requireAuth }, async (request, reply) => {
    const { code } = request.params as { code: string };
    const res = artworks.listArtworks(request.authUser!, code);
    if (!res.ok) {
      return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
    }
    return reply.code(200).send({ ok: true, data: { artworks: res.data } });
  });

  app.get(
    "/api/rooms/:code/artworks/export",
    { preHandler: auth.requireAuth },
    async (request, reply) => {
      const { code } = request.params as { code: string };
      const res = artworks.buildOfflineGalleryHtml(request.authUser!, code);
      if (!res.ok) {
        return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
      }
      reply.type("text/html; charset=utf-8");
      reply.header("Content-Disposition", `attachment; filename="${res.data.filename}"`);
      return reply.code(200).send(res.data.html);
    }
  );

  app.get(
    "/api/rooms/:code/artworks/:artworkId/image.svg",
    { preHandler: auth.requireAuth },
    async (request, reply) => {
      const { code, artworkId } = request.params as { code: string; artworkId: string };
      const query = (request.query ?? {}) as { download?: string };
      const res = artworks.getArtworkSvg(request.authUser!, code, artworkId);
      if (!res.ok) {
        return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
      }
      reply.type("image/svg+xml; charset=utf-8");
      reply.header("X-Content-Type-Options", "nosniff");
      if (query.download === "1") {
        reply.header("Content-Disposition", `attachment; filename="${res.data.filename}"`);
      }
      return reply.code(200).send(res.data.svg);
    }
  );
}
