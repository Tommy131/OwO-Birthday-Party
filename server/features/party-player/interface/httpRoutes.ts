import fs from "node:fs";
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import type { AppConfig } from "../../../framework/config.js";
import type { Result } from "../../../framework/result.js";
import type { AuthMiddleware } from "../../auth/interface/httpRoutes.js";
import type { PartyPlayerService } from "../application/partyPlayerService.js";
import { parseByteRange } from "../domain/media.js";

const commandSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("play") }),
  z.object({ action: z.literal("pause") }),
  z.object({ action: z.literal("next") }),
  z.object({ action: z.literal("prev") }),
  z.object({ action: z.literal("seek"), positionSec: z.number().finite().min(0) }),
  z.object({ action: z.literal("select"), trackId: z.string().min(1).max(64) }),
  z.object({ action: z.literal("mode"), playMode: z.enum(["sequence", "loop_one", "shuffle"]) }),
  z.object({ action: z.literal("volume"), volume: z.number().min(0).max(1) }),
]);

const deviceSchema = z.object({ deviceId: z.string().trim().min(8).max(64) });
const settingsSchema = z.object({ guestControl: z.boolean() });
const reportSchema = deviceSchema.extend({
  revision: z.number().int(),
  positionSec: z.number().finite().min(0).nullable(),
  durationSec: z.number().finite().positive().nullable(),
  endedTrackId: z.string().max(64).optional(),
});
const urlTrackSchema = z.object({
  url: z.string().trim().min(1).max(600),
  title: z.string().trim().max(140).default(""),
});
const jamSchema = z.object({
  url: z.string().trim().min(1).max(400),
  label: z.string().trim().max(120).default(""),
});
const uploadQuerySchema = z.object({ title: z.string().max(200).default("") });

function sendResult<T>(reply: FastifyReply, result: Result<T>, status = 200) {
  return result.ok
    ? reply.code(status).send({ ok: true, data: result.data })
    : reply.code(result.error.statusCode).send({ ok: false, error: result.error });
}

function sendInvalid(reply: FastifyReply) {
  return reply.code(400).send({
    ok: false,
    error: {
      code: "VALIDATION_ERROR",
      messageKey: "common.errorGeneric",
      message: "Invalid player request",
    },
  });
}

export function registerPartyPlayerRoutes(
  app: FastifyInstance,
  config: AppConfig,
  service: PartyPlayerService,
  auth: AuthMiddleware
): void {
  const member = { preHandler: auth.requireAuth };
  const host = { preHandler: auth.requireHost };

  app.get("/api/player", member, async (_request, reply) =>
    reply.send({ ok: true, data: service.snapshot() })
  );

  app.post("/api/player/control", member, async (request, reply) => {
    const parsed = commandSchema.safeParse(request.body);
    if (!parsed.success) return sendInvalid(reply);
    return sendResult(reply, service.control(request.authUser!, parsed.data));
  });

  app.put("/api/player/settings", host, async (request, reply) => {
    const parsed = settingsSchema.safeParse(request.body);
    if (!parsed.success) return sendInvalid(reply);
    return reply.send({ ok: true, data: service.setGuestControl(parsed.data.guestControl) });
  });

  app.post("/api/player/speaker", host, async (request, reply) => {
    const parsed = deviceSchema.safeParse(request.body);
    if (!parsed.success) return sendInvalid(reply);
    const data = service.claimSpeaker(request.authUser!, parsed.data.deviceId);
    return reply.send({ ok: true, data });
  });

  app.delete("/api/player/speaker", host, async (_request, reply) =>
    reply.send({ ok: true, data: service.releaseSpeaker() })
  );

  app.post("/api/player/speaker/report", host, async (request, reply) => {
    const parsed = reportSchema.safeParse(request.body);
    if (!parsed.success) return sendInvalid(reply);
    return sendResult(reply, service.report(request.authUser!, parsed.data));
  });

  app.addContentTypeParser(
    "application/octet-stream",
    { parseAs: "buffer" },
    (_request, body, done) => done(null, body)
  );

  app.post(
    "/api/player/tracks/upload",
    // `onRequest`: reject anonymous callers before a large body is read into memory.
    { onRequest: auth.requireAuth, bodyLimit: config.maxAudioSizeMb * 1024 * 1024 },
    async (request, reply) => {
      const query = uploadQuerySchema.safeParse(request.query);
      if (!query.success || !Buffer.isBuffer(request.body)) return sendInvalid(reply);
      return sendResult(
        reply,
        service.addUpload(request.authUser!, query.data.title, request.body),
        201
      );
    }
  );

  app.post("/api/player/tracks/url", member, async (request, reply) => {
    const parsed = urlTrackSchema.safeParse(request.body);
    if (!parsed.success) return sendInvalid(reply);
    return sendResult(
      reply,
      service.addUrl(request.authUser!, parsed.data.url, parsed.data.title),
      201
    );
  });

  app.delete("/api/player/tracks/:id", member, async (request, reply) => {
    const { id } = request.params as { id: string };
    return sendResult(reply, service.removeTrack(request.authUser!, id));
  });

  // Range support is required for seeking, and by Safari for any audio playback.
  app.get("/api/player/media/:filename", member, async (request, reply) => {
    const { filename } = request.params as { filename: string };
    const found = service.findMedia(filename);
    if (!found.ok) return sendResult(reply, found);
    const { filePath, mime, size } = found.data;
    const range = parseByteRange(request.headers.range, size);

    reply
      .header("Accept-Ranges", "bytes")
      .header("X-Content-Type-Options", "nosniff")
      // Login-gated: shared caches (CDN edges cache audio extensions by default) must not store it.
      .header("Cache-Control", "private, no-store");

    if (range === "unsatisfiable") {
      return reply.code(416).header("Content-Range", `bytes */${size}`).send();
    }
    reply.header("Content-Type", mime);
    if (!range) {
      return reply.header("Content-Length", size).send(fs.createReadStream(filePath));
    }
    return reply
      .code(206)
      .header("Content-Range", `bytes ${range.start}-${range.end}/${size}`)
      .header("Content-Length", range.end - range.start + 1)
      .send(fs.createReadStream(filePath, { start: range.start, end: range.end }));
  });

  app.put("/api/player/jam", host, async (request, reply) => {
    const parsed = jamSchema.safeParse(request.body);
    if (!parsed.success) return sendInvalid(reply);
    return sendResult(
      reply,
      service.bindJam(request.authUser!, parsed.data.url, parsed.data.label)
    );
  });

  app.delete("/api/player/jam", host, async (_request, reply) =>
    reply.send({ ok: true, data: service.clearJam() })
  );
}
