import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { normalizeLocale } from "../../auth/application/oidcService.js";
import type { AuthMiddleware } from "../../auth/interface/httpRoutes.js";
import type { InvitationService } from "../application/invitationService.js";
import type { GeocodingPort } from "../domain/geocoding.js";

const localizedTextSchema = z.object({
  de: z.string().min(1).max(400),
  en: z.string().min(1).max(400),
  "zh-CN": z.string().min(1).max(400),
  id: z.string().min(1).max(400),
});

const createInvitationSchema = z.object({
  eventTitle: localizedTextSchema,
  eventTimeUtc: z.string().datetime(),
  location: z.string().min(1).max(300),
  locationLat: z.number().min(-90).max(90).nullable().optional(),
  locationLng: z.number().min(-180).max(180).nullable().optional(),
  locationDisplayName: z.string().max(400).nullable().optional(),
  locationCity: z.string().trim().min(1).max(80),
  localizeAddress: z.boolean().optional(),
  localizeCity: z.boolean().optional(),
  // Retired: the host's note replaced it. Old clients may still send it; it is ignored.
  welcomeMessage: localizedTextSchema.optional(),
  customNoteHtml: z.string().max(8000).optional(),
  expiresAt: z.string().datetime().nullable().optional(),
});

const submitRsvpSchema = z.object({
  status: z.enum(["attending", "maybe", "declined"]),
  participation: z.enum(["dinner", "games_only"]).default("dinner"),
  preferredLocale: z.enum(["de", "en", "zh-CN", "id"]),
  dietaryNote: z.string().max(300).default(""),
  wishMessage: z.string().max(600).default(""),
});

export function registerInvitationRoutes(
  app: FastifyInstance,
  service: InvitationService,
  auth: AuthMiddleware,
  geocodingPort: GeocodingPort
): void {
  // OpenStreetMap Nominatim search & reverse geocoding (host-only)
  app.get(
    "/api/invitations/geo/search",
    { preHandler: auth.requireHost },
    async (request, reply) => {
      const query = request.query as { q?: string; lang?: string };
      const q = (query.q ?? "").trim();
      if (q.length < 2) {
        return reply.code(200).send({ ok: true, data: { places: [] } });
      }
      const res = await geocodingPort.search(q, normalizeLocale(query.lang));
      if (!res.ok) {
        return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
      }
      return reply.code(200).send({ ok: true, data: { places: res.data } });
    }
  );

  app.get(
    "/api/invitations/geo/reverse",
    { preHandler: auth.requireHost },
    async (request, reply) => {
      const query = request.query as { lat?: string; lng?: string; lang?: string };
      const lat = Number(query.lat);
      const lng = Number(query.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        return reply.code(400).send({
          ok: false,
          error: {
            code: "VALIDATION_ERROR",
            messageKey: "invitations.invalidCoordinates",
            message: "Invalid latitude or longitude",
          },
        });
      }
      const res = await geocodingPort.reverse(lat, lng, normalizeLocale(query.lang));
      if (!res.ok) {
        return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
      }
      return reply.code(200).send({ ok: true, data: { place: res.data } });
    }
  );

  // Publicly readable invitation landing metadata (never leaks other guests' PII)
  app.get("/api/invitations/:code", async (request, reply) => {
    const { code } = request.params as { code: string };
    const currentUser = auth.resolveUserFromCookieHeader(request.headers.cookie);
    const lang = (request.query as { lang?: string }).lang;
    const res = service.getPublicInvitation(code, currentUser, normalizeLocale(lang));
    if (!res.ok) {
      return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
    }
    return reply.code(200).send({ ok: true, data: res.data });
  });

  app.post(
    "/api/invitations",
    { preHandler: auth.requireHost },
    async (request, reply) => {
      const parsed = createInvitationSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          ok: false,
          error: {
            code: "VALIDATION_ERROR",
            messageKey: "invitations.invalidPayload",
            message: "Invalid invitation fields",
          },
        });
      }
      const res = await service.createInvitation(request.authUser!, parsed.data);
      if (!res.ok) {
        return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
      }
      return reply.code(201).send({ ok: true, data: res.data });
    }
  );

  app.get(
    "/api/invitations",
    { preHandler: auth.requireHost },
    async (request, reply) => {
      const items = service.listHostInvitations(request.authUser!);
      return reply.code(200).send({ ok: true, data: { items } });
    }
  );

  app.post(
    "/api/invitations/:code/rsvp",
    { preHandler: auth.requireAuth },
    async (request, reply) => {
      const { code } = request.params as { code: string };
      const parsed = submitRsvpSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          ok: false,
          error: {
            code: "VALIDATION_ERROR",
            messageKey: "invitations.invalidRsvp",
            message: "Invalid RSVP payload",
          },
        });
      }
      const res = service.submitRsvp(request.authUser!, code, parsed.data);
      if (!res.ok) {
        return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
      }
      return reply.code(200).send({ ok: true, data: { rsvp: res.data } });
    }
  );

  app.delete(
    "/api/invitations/:id",
    { preHandler: auth.requireHost },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const res = service.deleteInvitation(request.authUser!, id);
      if (!res.ok) {
        return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
      }
      return reply.code(200).send({ ok: true, data: res.data });
    }
  );
}
