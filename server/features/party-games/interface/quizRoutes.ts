import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import {
  QUIZ_LIMITS,
  QUIZ_SCHEMA_VERSION,
  type QuizDraft,
  type QuizQuestion,
} from "../../../../src/domain/quiz.js";
import type { Result } from "../../../framework/result.js";
import type { AuthMiddleware } from "../../auth/interface/httpRoutes.js";
import type { QuizBankService } from "../application/quizBankService.js";

const text = (max: number) =>
  z.strictObject({
    en: z.string().max(max).optional(),
    "zh-CN": z.string().max(max).optional(),
    de: z.string().max(max).optional(),
    id: z.string().max(max).optional(),
  });

const draftSchema = z.strictObject({
  baseLocale: z.enum(["en", "zh-CN", "de", "id"]),
  multiple: z.boolean(),
  question: text(QUIZ_LIMITS.questionLength),
  options: z.array(text(QUIZ_LIMITS.optionLength)).max(QUIZ_LIMITS.maxOptions),
  correctIndexes: z.array(z.number().int().min(0)).max(QUIZ_LIMITS.maxOptions),
  funFact: text(QUIZ_LIMITS.funFactLength).default({}),
});

const importSchema = z.strictObject({
  schemaVersion: z.literal(QUIZ_SCHEMA_VERSION),
  questions: z.array(draftSchema).min(1).max(QUIZ_LIMITS.questions),
});

function invalid(reply: FastifyReply) {
  return reply.code(400).send({
    ok: false,
    error: {
      code: "VALIDATION_ERROR",
      messageKey: "quiz.error.invalidFormat",
      message: "Invalid quiz question",
    },
  });
}

function send(reply: FastifyReply, result: Result<QuizQuestion[]>) {
  if (!result.ok) {
    return reply.code(result.error.statusCode).send({ ok: false, error: result.error });
  }
  return reply.send({ ok: true, data: { questions: result.data } });
}

/** Host only: guests would otherwise read the answers before the match. */
export function registerQuizRoutes(
  app: FastifyInstance,
  quiz: QuizBankService,
  auth: AuthMiddleware
): void {
  const host = { preHandler: auth.requireHost };

  app.get("/api/quiz/questions", host, async (_request, reply) =>
    reply.header("Cache-Control", "no-store").send({ ok: true, data: { questions: quiz.list() } })
  );

  app.post("/api/quiz/questions", host, async (request, reply) => {
    const parsed = draftSchema.safeParse(request.body);
    return parsed.success ? send(reply, quiz.add([parsed.data as QuizDraft])) : invalid(reply);
  });

  app.post("/api/quiz/questions/import", host, async (request, reply) => {
    const parsed = importSchema.safeParse(request.body);
    return parsed.success
      ? send(reply, quiz.add(parsed.data.questions as QuizDraft[]))
      : invalid(reply);
  });

  app.put("/api/quiz/questions/:id", host, async (request, reply) => {
    const parsed = draftSchema.safeParse(request.body);
    const { id } = request.params as { id: string };
    return parsed.success ? send(reply, quiz.update(id, parsed.data as QuizDraft)) : invalid(reply);
  });

  app.delete("/api/quiz/questions/:id", host, async (request, reply) => {
    const { id } = request.params as { id: string };
    return send(reply, quiz.remove(id));
  });
}
