import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AuthMiddleware } from "../../auth/interface/httpRoutes.js";
import type { PhotoWallService } from "../application/photoWallService.js";

const uploadPhotoSchema = z.object({
  imageBase64: z.string().min(10),
  captionText: z.string().max(120).default("Party Snapshot"),
  wishOriginal: z.string().max(500).default(""),
  // Any real pixel size is accepted; the service clamps it for layout purposes.
  naturalWidth: z.number().int().positive().max(100_000).default(600),
  naturalHeight: z.number().int().positive().max(100_000).default(450),
  /** Who is in the photo; feeds the icebreaker photo goals. */
  participantUserIds: z.array(z.string().min(1).max(100)).max(50).default([]),
});

const arrangeSchema = z.object({
  positions: z
    .array(
      z.object({
        photoId: z.string().min(1).max(100),
        x: z.number().finite(),
        y: z.number().finite(),
      })
    )
    .max(500),
});

const movePhotoSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  bringToFront: z.boolean().optional(),
});

const reactSchema = z.object({
  reaction: z.enum(["cake", "party", "heart", "fire"]),
});

const danmuSchema = z.object({
  text: z.string().min(1).max(200),
  locale: z.enum(["de", "en", "zh-CN", "id"]).optional(),
});

export function registerPhotoWallRoutes(
  app: FastifyInstance,
  photoWallService: PhotoWallService,
  auth: AuthMiddleware
): void {
  app.get("/api/rooms/:code/photos", { preHandler: auth.requireAuth }, async (request, reply) => {
    const { code } = request.params as { code: string };
    const res = photoWallService.listPhotos(request.authUser!, code);
    if (!res.ok) {
      return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
    }
    return reply.code(200).send({ ok: true, data: { photos: res.data } });
  });

  app.post("/api/rooms/:code/photos", { preHandler: auth.requireAuth }, async (request, reply) => {
    const { code } = request.params as { code: string };
    const parsed = uploadPhotoSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          messageKey: "photoWall.invalidImage",
          message: "Invalid photo upload payload",
        },
      });
    }
    const res = photoWallService.uploadPhoto(request.authUser!, code, parsed.data);
    if (!res.ok) {
      return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
    }
    return reply.code(201).send({ ok: true, data: { photo: res.data } });
  });

  app.patch(
    "/api/rooms/:code/photos/:photoId/position",
    { preHandler: auth.requireAuth },
    async (request, reply) => {
      const { code, photoId } = request.params as { code: string; photoId: string };
      const parsed = movePhotoSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          ok: false,
          error: {
            code: "VALIDATION_ERROR",
            messageKey: "common.errorGeneric",
            message: "Invalid position coordinates",
          },
        });
      }
      const res = photoWallService.movePhoto(
        request.authUser!,
        code,
        photoId,
        parsed.data.x,
        parsed.data.y,
        parsed.data.bringToFront ?? true
      );
      if (!res.ok) {
        return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
      }
      return reply.code(200).send({ ok: true, data: res.data });
    }
  );

  app.post(
    "/api/rooms/:code/photos/:photoId/reactions",
    { preHandler: auth.requireAuth },
    async (request, reply) => {
      const { code, photoId } = request.params as { code: string; photoId: string };
      const parsed = reactSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          ok: false,
          error: {
            code: "VALIDATION_ERROR",
            messageKey: "common.errorGeneric",
            message: "Invalid reaction type",
          },
        });
      }
      const res = photoWallService.toggleReaction(
        request.authUser!,
        code,
        photoId,
        parsed.data.reaction
      );
      if (!res.ok) {
        return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
      }
      return reply.code(200).send({ ok: true, data: res.data });
    }
  );

  app.delete(
    "/api/rooms/:code/photos/:photoId",
    { preHandler: auth.requireAuth },
    async (request, reply) => {
      const { code, photoId } = request.params as { code: string; photoId: string };
      const res = photoWallService.deletePhoto(request.authUser!, code, photoId);
      if (!res.ok) {
        return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
      }
      return reply.code(200).send({ ok: true, data: res.data });
    }
  );

  app.post(
    "/api/rooms/:code/photos/arrange",
    // The validator walks the whole array before it checks `max`, so cap the request itself.
    { preHandler: auth.requireAuth, bodyLimit: 128 * 1024 },
    async (request, reply) => {
      const { code } = request.params as { code: string };
      const parsed = arrangeSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          ok: false,
          error: {
            code: "VALIDATION_ERROR",
            messageKey: "common.errorGeneric",
            message: "Invalid wall layout",
          },
        });
      }
      const res = photoWallService.arrangePhotos(request.authUser!, code, parsed.data.positions);
      if (!res.ok) {
        return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
      }
      return reply.code(200).send({ ok: true, data: res.data });
    }
  );

  app.delete(
    "/api/rooms/:code/danmu/:danmuId",
    { preHandler: auth.requireAuth },
    async (request, reply) => {
      const { code, danmuId } = request.params as { code: string; danmuId: string };
      const res = photoWallService.deleteDanmu(request.authUser!, code, danmuId);
      if (!res.ok) {
        return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
      }
      return reply.code(200).send({ ok: true, data: res.data });
    }
  );

  app.get(
    "/api/rooms/:code/photos/export",
    { preHandler: auth.requireAuth },
    async (request, reply) => {
      const { code } = request.params as { code: string };
      const res = photoWallService.exportRoomAlbumHtml(request.authUser!, code);
      if (!res.ok) {
        return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
      }
      return reply
        .code(200)
        .header("Content-Type", "text/html; charset=utf-8")
        .header("Content-Disposition", `attachment; filename="${res.data.filename}"`)
        .send(res.data.html);
    }
  );

  app.get("/api/media/:filename", { preHandler: auth.requireAuth }, async (request, reply) => {
    const { filename } = request.params as { filename: string };
    const res = photoWallService.readMediaFile(filename);
    if (!res.ok) {
      return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
    }
    return reply
      .code(200)
      .header("Content-Type", res.data.mimeType)
      .header("X-Content-Type-Options", "nosniff")
      // Login-gated: shared caches (CDN edges cache image extensions by default) must not store it.
      .header("Cache-Control", "private, no-store")
      .send(res.data.content);
  });

  app.get("/api/rooms/:code/danmu", { preHandler: auth.requireAuth }, async (request, reply) => {
    const { code } = request.params as { code: string };
    const res = photoWallService.listDanmu(request.authUser!, code);
    if (!res.ok) {
      return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
    }
    return reply.code(200).send({ ok: true, data: { danmu: res.data } });
  });

  app.post("/api/rooms/:code/danmu", { preHandler: auth.requireAuth }, async (request, reply) => {
    const { code } = request.params as { code: string };
    const parsed = danmuSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          messageKey: "tv.emptyDanmu",
          message: "Wish message cannot be empty",
        },
      });
    }
    const res = photoWallService.postDanmu(
      request.authUser!,
      code,
      parsed.data.text,
      parsed.data.locale
    );
    if (!res.ok) {
      return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
    }
    return reply.code(201).send({ ok: true, data: { danmu: res.data } });
  });
}
