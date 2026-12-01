import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AuthMiddleware } from "../../auth/interface/httpRoutes.js";
import type { PartyGameService } from "../application/partyGameService.js";

const startSchema = z.object({
  game: z.enum(["werewolf", "undercover", "missions", "trivia"]),
  godView: z.boolean().optional(),
});

const stepSchema = z.object({
  targetUserId: z.string().optional(),
  clue: z.string().max(160).optional(),
  godView: z.boolean().optional(),
});

const triviaSchema = z.object({
  optionIndex: z.number().int().min(0).max(10),
});

const reportSchema = z.object({
  locale: z.enum(["de", "en", "zh-CN", "id"]).optional(),
});

export function registerPartyGameRoutes(
  app: FastifyInstance,
  partyGameService: PartyGameService,
  auth: AuthMiddleware
): void {
  app.get("/api/rooms/:code/game/catalog", { preHandler: auth.requireAuth }, async (request, reply) => {
    const { code } = request.params as { code: string };
    const res = partyGameService.getCatalog(request.authUser!, code);
    if (!res.ok) return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
    return reply.code(200).send({ ok: true, data: res.data });
  });

  app.get("/api/rooms/:code/game", { preHandler: auth.requireAuth }, async (request, reply) => {
    const { code } = request.params as { code: string };
    const query = (request.query ?? {}) as { godView?: string };
    const godView = query.godView === "1" || query.godView === "true";
    const res = partyGameService.getGameView(request.authUser!, code, godView);
    if (!res.ok) return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
    return reply.code(200).send({ ok: true, data: res.data });
  });

  app.post("/api/rooms/:code/game/start", { preHandler: auth.requireAuth }, async (request, reply) => {
    const { code } = request.params as { code: string };
    const parsed = startSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        ok: false,
        error: { code: "VALIDATION_ERROR", messageKey: "common.errorGeneric", message: "Invalid game selection" },
      });
    }
    const res = partyGameService.startGame(
      request.authUser!,
      code,
      parsed.data.game,
      parsed.data.godView ?? false
    );
    if (!res.ok) return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
    return reply.code(201).send({ ok: true, data: res.data });
  });

  app.post("/api/rooms/:code/game/step", { preHandler: auth.requireAuth }, async (request, reply) => {
    const { code } = request.params as { code: string };
    const parsed = stepSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({
        ok: false,
        error: { code: "VALIDATION_ERROR", messageKey: "common.errorGeneric", message: "Invalid game step input" },
      });
    }
    const res = partyGameService.stepGame(request.authUser!, code, parsed.data);
    if (!res.ok) return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
    return reply.code(200).send({ ok: true, data: res.data });
  });

  app.post("/api/rooms/:code/game/end", { preHandler: auth.requireAuth }, async (request, reply) => {
    const { code } = request.params as { code: string };
    const res = partyGameService.endGame(request.authUser!, code);
    if (!res.ok) return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
    return reply.code(200).send({ ok: true, data: res.data });
  });

  app.post(
    "/api/rooms/:code/game/missions/:missionId/toggle",
    { preHandler: auth.requireAuth },
    async (request, reply) => {
      const { code, missionId } = request.params as { code: string; missionId: string };
      const res = partyGameService.toggleMission(request.authUser!, code, missionId);
      if (!res.ok) return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
      return reply.code(200).send({ ok: true, data: res.data });
    }
  );

  app.post(
    "/api/rooms/:code/game/trivia/:questionId/answer",
    { preHandler: auth.requireAuth },
    async (request, reply) => {
      const { code, questionId } = request.params as { code: string; questionId: string };
      const parsed = triviaSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          ok: false,
          error: { code: "VALIDATION_ERROR", messageKey: "common.errorGeneric", message: "Invalid trivia answer" },
        });
      }
      const res = partyGameService.submitTriviaAnswer(
        request.authUser!,
        code,
        questionId,
        parsed.data.optionIndex
      );
      if (!res.ok) return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
      return reply.code(200).send({ ok: true, data: res.data });
    }
  );

  app.post(
    "/api/rooms/:code/game/report",
    { preHandler: auth.requireAuth },
    async (request, reply) => {
      const { code } = request.params as { code: string };
      const parsed = reportSchema.safeParse(request.body ?? {});
      if (!parsed.success) {
        return reply.code(400).send({
          ok: false,
          error: { code: "VALIDATION_ERROR", messageKey: "common.errorGeneric", message: "Invalid report parameters" },
        });
      }
      const res = await partyGameService.generateBattleReport(
        request.authUser!,
        code,
        parsed.data.locale
      );
      if (!res.ok) return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
      return reply.code(200).send({ ok: true, data: res.data });
    }
  );
}
