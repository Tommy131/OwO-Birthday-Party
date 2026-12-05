import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AccessService } from "../../access/application/accessService.js";
import type { AuthUser } from "../../auth/domain/types.js";
import type { AuthMiddleware } from "../../auth/interface/httpRoutes.js";
import type { LyricsService } from "../application/lyricsService.js";
import type { SongRequestService } from "../application/songRequestService.js";
import type { SpotifyService } from "../application/spotifyService.js";

const searchSchema = z.object({ q: z.string().trim().min(1).max(80) });
const requestSchema = z.object({ trackId: z.string().regex(/^[A-Za-z0-9]{22}$/) });

// An empty secret keeps the stored one.
const appSchema = z.object({
  clientId: z.string().trim().regex(/^[A-Za-z0-9]{8,128}$/),
  clientSecret: z.string().trim().regex(/^[A-Za-z0-9]{8,128}$/).or(z.literal("")),
});

const callbackSchema = z.object({
  state: z.string().min(1).max(200),
  code: z.string().min(1).max(2000),
});

export function registerSpotifyRoutes(
  app: FastifyInstance,
  spotify: SpotifyService,
  lyrics: LyricsService,
  songs: SongRequestService,
  access: AccessService,
  auth: AuthMiddleware
): void {
  const host = { preHandler: auth.requireHost };

  app.get("/api/spotify", host, async (_request, reply) =>
    reply.send({ ok: true, data: spotify.status() })
  );

  app.get("/api/spotify/app", host, async (_request, reply) =>
    reply.send({ ok: true, data: spotify.appSettings() })
  );

  app.put("/api/spotify/app", host, async (request, reply) => {
    const parsed = appSchema.safeParse(request.body);
    const saved = parsed.success && spotify.saveApp(parsed.data.clientId, parsed.data.clientSecret);
    if (!saved) {
      return reply.code(400).send({
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          messageKey: parsed.success ? "spotifyApp.secretRequired" : "spotifyApp.invalid",
          message: "Invalid Spotify app credentials",
        },
      });
    }
    return reply.send({ ok: true, data: spotify.appSettings() });
  });

  app.delete("/api/spotify/app", host, async (_request, reply) => {
    spotify.clearApp();
    return reply.send({ ok: true, data: spotify.appSettings() });
  });

  // For the screen: the words of the song it is showing, never of a song a client names.
  app.get("/api/spotify/lyrics", { preHandler: auth.requireAuth }, async (request, reply) => {
    if (!access.canUseTv(request.authUser!)) {
      return reply.code(403).send({
        ok: false,
        error: {
          code: "FORBIDDEN",
          messageKey: "access.tvForbidden",
          message: "The shared screen is not open to you",
        },
      });
    }
    const track = spotify.nowPlaying();
    const data = track
      ? await lyrics.forTrack(track)
      : { trackId: "", synced: false, lines: [] };
    return reply.send({ ok: true, data });
  });

  // Song requests: guests of a running party, never the television.
  const guest = { preHandler: auth.requireAuth };
  const mayRequest = (user: AuthUser) =>
    !access.isScreen(user) && (access.canUsePartySpaces(user) || access.canUseTv(user));
  const refused = {
    ok: false,
    error: { code: "FORBIDDEN", messageKey: "songs.closed", message: "Requests are closed" },
  };
  const invalid = {
    ok: false,
    error: { code: "VALIDATION_ERROR", messageKey: "common.errorGeneric", message: "Invalid" },
  };

  app.get("/api/spotify/search", guest, async (request, reply) => {
    if (!mayRequest(request.authUser!)) return reply.code(403).send(refused);
    const parsed = searchSchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send(invalid);
    const result = await songs.search(request.authUser!, parsed.data.q);
    return result.ok
      ? reply.send({ ok: true, data: { tracks: result.data } })
      : reply.code(result.error.statusCode).send({ ok: false, error: result.error });
  });

  app.post("/api/spotify/requests", guest, async (request, reply) => {
    if (!mayRequest(request.authUser!)) return reply.code(403).send(refused);
    const parsed = requestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send(invalid);
    const result = await songs.request(request.authUser!, parsed.data.trackId);
    return result.ok
      ? reply.send({ ok: true, data: result.data })
      : reply.code(result.error.statusCode).send({ ok: false, error: result.error });
  });

  app.delete("/api/spotify", host, async (_request, reply) => {
    spotify.disconnect();
    return reply.send({ ok: true, data: spotify.status() });
  });

  // A page navigation, not an API call: it ends at Spotify.
  app.get("/api/spotify/connect", host, async (request, reply) => {
    const url = spotify.authorizeUrl(request.authUser!.id);
    return reply.redirect(url ?? "/settings?spotify=unconfigured");
  });

  app.get("/api/spotify/callback", host, async (request, reply) => {
    const parsed = callbackSchema.safeParse(request.query);
    const ok =
      parsed.success &&
      (await spotify.connect(request.authUser!.id, parsed.data.state, parsed.data.code));
    return reply.redirect(`/settings?spotify=${ok ? "connected" : "failed"}`);
  });
}
