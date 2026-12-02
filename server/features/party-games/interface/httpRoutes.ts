import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { GAME_KINDS, type GameSlot } from "../../../../src/domain/gameViews.js";
import type { Result } from "../../../framework/result.js";
import type { AuthMiddleware } from "../../auth/interface/httpRoutes.js";
import type {
  PartyGameService,
  SessionTarget,
  ViewOptions,
} from "../application/partyGameService.js";

const userId = z.string().min(1).max(100);

const strokeSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  width: z.number().finite().min(0.001).max(0.1),
  points: z
    .array(
      z.object({
        x: z.number().finite().min(0).max(1),
        y: z.number().finite().min(0).max(1),
      })
    )
    .min(1)
    .max(500),
});

const actionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("guard_protect"), targetUserId: userId.nullable() }),
  z.object({ type: z.literal("wolf_vote"), targetUserId: userId }),
  z.object({ type: z.literal("seer_check"), targetUserId: userId }),
  z.object({
    type: z.literal("witch_act"),
    save: z.boolean(),
    poisonTargetUserId: userId.nullable(),
  }),
  z.object({ type: z.literal("hunter_shoot"), targetUserId: userId.nullable() }),
  z.object({ type: z.literal("ready") }),
  z.object({ type: z.literal("end_speech"), text: z.string().max(300).optional() }),
  z.object({ type: z.literal("day_vote"), targetUserId: userId.nullable() }),
  z.object({ type: z.literal("peek_done") }),
  z.object({ type: z.literal("clue"), text: z.string().max(160) }),
  z.object({ type: z.literal("vote"), targetUserId: userId }),
  z.object({ type: z.literal("mission_submit"), missionId: z.string().min(1).max(100) }),
  z.object({
    type: z.literal("mission_text"),
    missionId: z.string().min(1).max(100),
    text: z.string().max(300),
  }),
  z.object({
    type: z.literal("mission_ready"),
    missionId: z.string().min(1).max(100),
    ready: z.boolean(),
  }),
  z.object({ type: z.literal("trivia_answer"), optionIndex: z.number().int().min(0).max(10) }),
  z.object({ type: z.literal("draw_guess_submit"), text: z.string().min(1).max(100) }),
  z.object({ type: z.literal("draw_guess_choose"), index: z.number().int().min(0).max(2) }),
  z.object({ type: z.literal("draw_chain_judge"), matched: z.boolean() }),
  z.object({ type: z.literal("gallery_vote"), entryId: z.string().min(1).max(16) }),
  z.object({ type: z.literal("draw_chain_submit_text"), text: z.string().min(1).max(120) }),
  z.object({ type: z.literal("draw_chain_submit_drawing"), strokes: z.array(strokeSchema).max(200) }),
]);

const canvasOpSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("upsert_stroke"), stroke: strokeSchema }),
  z.object({ op: z.literal("undo") }),
  z.object({ op: z.literal("clear") }),
]);

const drawBodySchema = z.object({
  op: canvasOpSchema,
  gameId: z.string().min(1).max(100).optional(),
});

const lobbySchema = z.object({
  kind: z.enum(GAME_KINDS),
  playAgainGameId: z.string().min(1).max(100).optional(),
});
const optionsSchema = z.object({ speechSeconds: z.number().int().min(15).max(300) });
const stepSchema = z.object({ seq: z.number().int().min(0) });
const submitSchema = stepSchema.extend({
  action: actionSchema,
  gameId: z.string().min(1).max(100).optional(),
});
const reportSchema = z.object({ locale: z.enum(["de", "en", "zh-CN", "id"]) });

function gameIdOf(request: FastifyRequest): string | undefined {
  const raw = (request.query as { gameId?: string } | undefined)?.gameId;
  return raw && raw.trim().length > 0 ? raw.trim() : undefined;
}

function viewOptions(request: FastifyRequest): ViewOptions {
  const query = (request.query ?? {}) as { godView?: string; audience?: string };
  return {
    godView: query.godView === "1",
    audience: query.audience === "1",
    gameId: gameIdOf(request),
  };
}

function targetOf(request: FastifyRequest): SessionTarget {
  const query = (request.query ?? {}) as { slot?: string };
  const slot: GameSlot | undefined = query.slot === "side" ? "side" : query.slot === "main" ? "main" : undefined;
  return {
    gameId: gameIdOf(request),
    slot,
  };
}

function send<T>(reply: FastifyReply, result: Result<T>, status = 200) {
  if (!result.ok) {
    return reply.code(result.error.statusCode).send({ ok: false, error: result.error });
  }
  return reply.code(status).send({ ok: true, data: result.data });
}

function parse<T>(reply: FastifyReply, schema: z.ZodType<T>, body: unknown): T | null {
  const parsed = schema.safeParse(body ?? {});
  if (!parsed.success) {
    void reply.code(400).send({
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        messageKey: "games.error.invalidAction",
        message: "Invalid game request",
      },
    });
    return null;
  }
  return parsed.data;
}

export function registerPartyGameRoutes(
  app: FastifyInstance,
  games: PartyGameService,
  auth: AuthMiddleware
): void {
  const guard = { preHandler: auth.requireAuth };
  const code = (request: FastifyRequest) => (request.params as { code: string }).code;

  app.get("/api/rooms/:code/game", guard, async (request, reply) =>
    send(reply, games.getGame(request.authUser!, code(request), viewOptions(request)))
  );

  app.post("/api/rooms/:code/game/lobby", guard, async (request, reply) => {
    const body = parse(reply, lobbySchema, request.body);
    if (!body) return reply;
    return send(
      reply,
      games.openLobby(
        request.authUser!,
        code(request),
        body.kind,
        viewOptions(request),
        body.playAgainGameId
      ),
      201
    );
  });

  app.post("/api/rooms/:code/game/options", guard, async (request, reply) => {
    const body = parse(reply, optionsSchema, request.body);
    if (!body) return reply;
    return send(
      reply,
      games.updateOptions(
        request.authUser!,
        code(request),
        body.speechSeconds,
        targetOf(request),
        viewOptions(request)
      )
    );
  });

  app.post("/api/rooms/:code/game/seat", guard, async (request, reply) =>
    send(
      reply,
      games.joinSeat(request.authUser!, code(request), targetOf(request), viewOptions(request))
    )
  );

  app.delete("/api/rooms/:code/game/seat", guard, async (request, reply) =>
    send(
      reply,
      games.leaveSeat(request.authUser!, code(request), targetOf(request), viewOptions(request))
    )
  );

  app.delete("/api/rooms/:code/game/seats/:userId", guard, async (request, reply) => {
    const target = (request.params as { userId: string }).userId;
    return send(
      reply,
      games.removeSeat(
        request.authUser!,
        code(request),
        target,
        targetOf(request),
        viewOptions(request)
      )
    );
  });

  app.post("/api/rooms/:code/game/start", guard, async (request, reply) =>
    send(
      reply,
      games.start(request.authUser!, code(request), targetOf(request), viewOptions(request))
    )
  );

  app.post("/api/rooms/:code/game/actions", guard, async (request, reply) => {
    const body = parse(reply, submitSchema, request.body);
    if (!body) return reply;
    const target = targetOf(request);
    if (body.gameId) target.gameId = body.gameId;
    return send(
      reply,
      games.act(request.authUser!, code(request), body.seq, body.action, target, viewOptions(request))
    );
  });

  app.post("/api/rooms/:code/game/draw", guard, async (request, reply) => {
    const body = parse(reply, drawBodySchema, request.body);
    if (!body) return reply;
    const target = targetOf(request);
    if (body.gameId) target.gameId = body.gameId;
    return send(reply, games.draw(request.authUser!, code(request), body.op, target));
  });

  app.post("/api/rooms/:code/game/advance", guard, async (request, reply) => {
    const body = parse(reply, stepSchema, request.body);
    if (!body) return reply;
    return send(
      reply,
      games.advance(
        request.authUser!,
        code(request),
        body.seq,
        targetOf(request),
        viewOptions(request)
      )
    );
  });

  app.post("/api/rooms/:code/game/end", guard, async (request, reply) =>
    send(reply, games.end(request.authUser!, code(request), targetOf(request), viewOptions(request)))
  );

  app.post("/api/rooms/:code/game/report", guard, async (request, reply) => {
    const body = parse(reply, reportSchema, request.body);
    if (!body) return reply;
    return send(
      reply,
      await games.generateReport(
        request.authUser!,
        code(request),
        body.locale,
        targetOf(request),
        viewOptions(request)
      )
    );
  });
}
