import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AuthMiddleware } from "../../auth/interface/httpRoutes.js";
import type { SetupService } from "../application/setupService.js";

const setupInputSchema = z.object({
  firstUserOnlyAdmin: z.boolean(),
  roomCreationPolicy: z.enum(["admin_only", "all_members"]),
  gameControlPolicy: z.enum(["admin_only", "all_members"]).optional(),
});

export function registerSetupRoutes(
  app: FastifyInstance,
  setupService: SetupService,
  auth: AuthMiddleware
): void {
  app.get("/api/setup/status", async (_request, reply) => {
    const status = setupService.getPublicStatus();
    return reply.code(200).send({ ok: true, data: status });
  });

  app.post("/api/setup/complete", async (request, reply) => {
    const parsed = setupInputSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          messageKey: "setup.invalidPayload",
          message: "Invalid setup configuration",
        },
      });
    }
    const callerUser = auth.resolveUserFromCookieHeader(request.headers.cookie);
    const res = setupService.completeInitialSetup(callerUser, parsed.data);
    if (!res.ok) {
      return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
    }
    return reply.code(200).send({ ok: true, data: res.data });
  });

  app.patch(
    "/api/setup/settings",
    { preHandler: auth.requireHost },
    async (request, reply) => {
      const parsed = setupInputSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          ok: false,
          error: {
            code: "VALIDATION_ERROR",
            messageKey: "setup.invalidPayload",
            message: "Invalid setup configuration",
          },
        });
      }
      const res = setupService.updateSettings(request.authUser!, parsed.data);
      if (!res.ok) {
        return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
      }
      return reply.code(200).send({ ok: true, data: res.data });
    }
  );
}
