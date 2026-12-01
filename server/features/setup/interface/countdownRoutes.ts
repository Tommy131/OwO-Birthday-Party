import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AuthMiddleware } from "../../auth/interface/httpRoutes.js";
import type { RealtimeHub } from "../../realtime/wsHub.js";
import type { SqliteSettingsStore } from "../infrastructure/sqliteSettingsStore.js";

const countdownSchema = z.object({
  cakeTimeUtc: z.string().datetime({ offset: true }).nullable(),
});

/** The cake-cutting moment: signed-in people read it, only the host sets it. */
export function registerCountdownRoutes(
  app: FastifyInstance,
  settings: SqliteSettingsStore,
  auth: AuthMiddleware,
  realtimeHub: RealtimeHub
): void {
  const read = () => ({ cakeTimeUtc: settings.getCakeTime() });

  app.get("/api/countdown", { preHandler: auth.requireAuth }, async (_request, reply) =>
    reply.code(200).send({ ok: true, data: read() })
  );

  app.put("/api/countdown", { preHandler: auth.requireHost }, async (request, reply) => {
    const parsed = countdownSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          messageKey: "tv.invalidCakeTime",
          message: "Invalid countdown time",
        },
      });
    }
    const { cakeTimeUtc } = parsed.data;
    settings.setCakeTime(cakeTimeUtc ? new Date(cakeTimeUtc).toISOString() : null);
    realtimeHub.broadcastAll({ type: "countdown.updated", payload: read() });
    return reply.code(200).send({ ok: true, data: read() });
  });
}
