import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AuthMiddleware } from "../../auth/interface/httpRoutes.js";
import type { AiHostService } from "../application/aiHostService.js";

const speakSchema = z.object({
  text: z.string().trim().min(1).max(500),
  locale: z.enum(["de", "en", "zh-CN", "id"]),
});

export function registerAiHostRoutes(
  app: FastifyInstance,
  aiHostService: AiHostService,
  auth: AuthMiddleware
): void {
  app.get("/api/ai-host/status", { preHandler: auth.requireAuth }, async (_request, reply) => {
    const status = await aiHostService.getStatus();
    return reply.code(200).send({ ok: true, data: status });
  });

  app.post("/api/ai-host/speak", { preHandler: auth.requireAuth }, async (request, reply) => {
    const parsed = speakSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          messageKey: "common.errorGeneric",
          message: "Invalid speech synthesis request",
        },
      });
    }
    const result = await aiHostService.speakText(parsed.data.text, parsed.data.locale);
    return reply.code(200).send({ ok: true, data: result });
  });
}
