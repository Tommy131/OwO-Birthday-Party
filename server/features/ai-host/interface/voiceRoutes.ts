/**
 * Cached speech. Clients name *what* to say (a match, a tutorial page); the server writes the
 * sentence itself, so nobody can have arbitrary text synthesized or stored.
 */
import fs from "node:fs";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { GAME_KINDS, type GameView } from "../../../../src/domain/gameViews.js";
import type { Result } from "../../../framework/result.js";
import type { AuthMiddleware } from "../../auth/interface/httpRoutes.js";
import type { AuthUser } from "../../auth/domain/types.js";
import type { VoiceService } from "../application/voiceService.js";

const locale = z.enum(["de", "en", "zh-CN", "id"]);
const match = {
  roomCode: z.string().trim().min(1).max(12),
  gameId: z.string().min(1).max(64),
  locale,
};

const speakSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("game"), ...match }),
  z.object({ kind: z.literal("report"), ...match }),
  z.object({
    kind: z.literal("tutorial"),
    game: z.enum(GAME_KINDS as unknown as [string, ...string[]]),
    step: z.string().regex(/^[a-z_]{1,30}$/),
    locale,
  }),
]);

/** The public view of one match, as the shared screen sees it. */
export type PublicGameLookup = (
  user: AuthUser,
  roomCode: string,
  gameId: string
) => Result<GameView | null>;

export function registerVoiceRoutes(
  app: FastifyInstance,
  voice: VoiceService,
  lookup: PublicGameLookup,
  auth: AuthMiddleware
): void {
  const invalid = {
    ok: false,
    error: {
      code: "VALIDATION_ERROR",
      messageKey: "common.errorGeneric",
      message: "Invalid speech request",
    },
  };

  app.post("/api/voice/clips", { preHandler: auth.requireAuth }, async (request, reply) => {
    const parsed = speakSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send(invalid);
    const body = parsed.data;

    if (body.kind === "tutorial") {
      const segments = voice.tutorialSegments(
        body.game as (typeof GAME_KINDS)[number],
        body.step,
        body.locale
      );
      if (!segments) return reply.code(400).send(invalid);
      return reply.send({ ok: true, data: { segments: await segments } });
    }

    const found = lookup(request.authUser!, body.roomCode, body.gameId);
    if (!found.ok) {
      return reply.code(found.error.statusCode).send({ ok: false, error: found.error });
    }
    const game = found.data;
    if (!game || game.gameId !== body.gameId) return reply.send({ ok: true, data: { segments: [] } });
    const segments =
      body.kind === "report"
        ? await voice.segments([game.reports[body.locale] ?? ""], body.locale)
        : await voice.matchSegments(game, body.locale);
    return reply.send({ ok: true, data: { segments } });
  });

  app.get("/api/voice/clips/:file", { preHandler: auth.requireAuth }, async (request, reply) => {
    const { file } = request.params as { file: string };
    const found = file.endsWith(".wav") ? voice.findClip(file.slice(0, -4)) : null;
    if (!found) {
      return reply.code(404).send({
        ok: false,
        error: { code: "NOT_FOUND", messageKey: "common.errorGeneric", message: "No such clip" },
      });
    }
    return (
      reply
        // The name is the hash of the content; `private` keeps shared caches out.
        .header("Cache-Control", "private, max-age=31536000, immutable")
        .header("X-Content-Type-Options", "nosniff")
        .type("audio/wav")
        .send(fs.readFileSync(found))
    );
  });

  app.delete("/api/voice/clips", { preHandler: auth.requireHost }, async (_request, reply) =>
    reply.send({ ok: true, data: { removed: voice.clear() } })
  );

  app.get("/api/voice/prewarm", { preHandler: auth.requireHost }, async (_request, reply) =>
    reply.send({ ok: true, data: voice.status() })
  );

  app.post("/api/voice/prewarm", { preHandler: auth.requireHost }, async (_request, reply) =>
    reply.code(202).send({ ok: true, data: voice.prewarmStatic() })
  );
}
