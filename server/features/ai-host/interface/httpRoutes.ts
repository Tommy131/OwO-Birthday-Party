import type { FastifyInstance } from "fastify";
import type { AuthMiddleware } from "../../auth/interface/httpRoutes.js";
import type { AiHostService } from "../application/aiHostService.js";

export function registerAiHostRoutes(
  app: FastifyInstance,
  aiHostService: AiHostService,
  auth: AuthMiddleware
): void {
  app.get("/api/ai-host/status", { preHandler: auth.requireAuth }, async (_request, reply) => {
    const status = await aiHostService.getStatus();
    return reply.code(200).send({ ok: true, data: status });
  });
}
