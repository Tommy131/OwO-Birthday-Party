import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AuthMiddleware } from "../../auth/interface/httpRoutes.js";
import type { RealtimeHub } from "../../realtime/wsHub.js";
import type { GuestWifiService } from "../application/guestWifiService.js";

const replaceSchema = z.object({ imageBase64: z.string().min(10) });

/** Everyone signed in may see the guest Wi-Fi picture; only the host replaces it. */
export function registerGuestWifiRoutes(
  app: FastifyInstance,
  wifi: GuestWifiService,
  auth: AuthMiddleware,
  realtimeHub: RealtimeHub
): void {
  app.get("/api/guest-wifi", { preHandler: auth.requireAuth }, async (_request, reply) =>
    reply.send({ ok: true, data: wifi.current() })
  );

  app.put("/api/guest-wifi", { preHandler: auth.requireHost }, async (request, reply) => {
    const parsed = replaceSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          messageKey: "photoWall.invalidImage",
          message: "Invalid image payload",
        },
      });
    }
    const result = wifi.replace(parsed.data.imageBase64);
    if (!result.ok) {
      return reply.code(result.error.statusCode).send({ ok: false, error: result.error });
    }
    realtimeHub.broadcastAll({ type: "guestWifi.updated", payload: { ...result.data } });
    return reply.send({ ok: true, data: result.data });
  });

  app.get("/api/guest-wifi/:filename", { preHandler: auth.requireAuth }, async (request, reply) => {
    const { filename } = request.params as { filename: string };
    const result = wifi.read(filename);
    if (!result.ok) {
      return reply.code(result.error.statusCode).send({ ok: false, error: result.error });
    }
    return reply
      .header("Content-Type", result.data.mimeType)
      .header("X-Content-Type-Options", "nosniff")
      // Login-gated, and every picture has a new name: browsers may keep it, shared caches not.
      .header("Cache-Control", "private, max-age=86400")
      .send(result.data.content);
  });
}
