import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { DANMU_SPEEDS, SCREEN_MODES } from "../../../../src/domain/screen.js";
import type { AuthMiddleware } from "../../auth/interface/httpRoutes.js";
import type { AccessService } from "../../access/application/accessService.js";
import type { ScreenService } from "../application/screenService.js";

const accountSchema = z.object({ userId: z.string().min(1).max(100).nullable() });
const patchSchema = z
  .object({
    mode: z.enum(SCREEN_MODES),
    danmu: z.boolean(),
    danmuSpeed: z.enum(DANMU_SPEEDS),
    slideshow: z.boolean(),
    narration: z.boolean(),
    lyrics: z.boolean(),
    requests: z.boolean(),
    locale: z.enum(["de", "en", "zh-CN", "id"]),
    nextSlide: z.boolean(),
  })
  .partial()
  .strict();
const heartbeatSchema = z.object({ reading: z.boolean() });

const invalid = {
  ok: false,
  error: {
    code: "VALIDATION_ERROR",
    messageKey: "common.errorGeneric",
    message: "Invalid screen request",
  },
};

export function registerScreenRoutes(
  app: FastifyInstance,
  screen: ScreenService,
  access: AccessService,
  auth: AuthMiddleware
): void {
  const member = { preHandler: auth.requireAuth };
  const host = { preHandler: auth.requireHost };

  app.get("/api/screen", member, async (_request, reply) =>
    reply.send({ ok: true, data: screen.snapshot() })
  );

  app.get("/api/screen/account", host, async (_request, reply) =>
    reply.send({ ok: true, data: screen.account() })
  );

  app.put("/api/screen/account", host, async (request, reply) => {
    const parsed = accountSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send(invalid);
    const result = screen.setAccount(parsed.data.userId);
    return result.ok
      ? reply.send({ ok: true, data: result.data })
      : reply.code(result.error.statusCode).send({ ok: false, error: result.error });
  });

  app.patch("/api/screen/state", host, async (request, reply) => {
    const parsed = patchSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send(invalid);
    return reply.send({ ok: true, data: screen.steer(parsed.data) });
  });

  app.post("/api/screen/watching", member, async (request, reply) => {
    // The music player is in everyone's hands during the party; outside it, only the screen's
    // operators make the server look. Others are ignored rather than refused: it is a ping.
    const user = request.authUser!;
    if (access.canUsePartySpaces(user) || access.canUseTv(user)) screen.watch();
    return reply.send({ ok: true, data: screen.snapshot() });
  });

  app.post("/api/screen/heartbeat", member, async (request, reply) => {
    const parsed = heartbeatSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send(invalid);
    if (!access.isScreen(request.authUser!)) {
      return reply.code(403).send({
        ok: false,
        error: {
          code: "FORBIDDEN",
          messageKey: "access.tvForbidden",
          message: "Only the screen account reports as the screen",
        },
      });
    }
    return reply.send({ ok: true, data: screen.heartbeat(parsed.data.reading) });
  });
}
