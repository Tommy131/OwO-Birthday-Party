import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AuthMiddleware } from "../../auth/interface/httpRoutes.js";
import type { FeedbackService } from "../application/feedbackService.js";

const submitSchema = z.object({
  answers: z.record(z.string().max(40), z.unknown()),
  anonymous: z.boolean().default(false),
});

const openSchema = z.object({ open: z.boolean() });

function invalid(message: string) {
  return {
    ok: false,
    error: { code: "VALIDATION_ERROR", messageKey: "feedback.invalid", message },
  };
}

export function registerFeedbackRoutes(
  app: FastifyInstance,
  service: FeedbackService,
  auth: AuthMiddleware
): void {
  app.get("/api/feedback", { preHandler: auth.requireAuth }, async (request, reply) =>
    reply.code(200).send({ ok: true, data: service.getForm(request.authUser!) })
  );

  app.put("/api/feedback", { preHandler: auth.requireAuth }, async (request, reply) => {
    const parsed = submitSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send(invalid("Invalid feedback payload"));
    const res = service.submit(request.authUser!, parsed.data);
    if (!res.ok) {
      return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
    }
    return reply.code(200).send({ ok: true, data: res.data });
  });

  app.get("/api/feedback/summary", { preHandler: auth.requireHost }, async (request, reply) =>
    reply.code(200).send({ ok: true, data: service.listForHost(request.authUser!) })
  );

  app.put("/api/feedback/open", { preHandler: auth.requireHost }, async (request, reply) => {
    const parsed = openSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send(invalid("Invalid payload"));
    return reply.code(200).send({ ok: true, data: service.setOpen(parsed.data.open) });
  });
}
