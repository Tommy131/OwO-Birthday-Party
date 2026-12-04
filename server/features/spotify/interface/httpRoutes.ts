import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AccessService } from "../../access/application/accessService.js";
import type { AuthMiddleware } from "../../auth/interface/httpRoutes.js";
import type { LyricsService } from "../application/lyricsService.js";
import type { SpotifyService } from "../application/spotifyService.js";

const callbackSchema = z.object({
  state: z.string().min(1).max(200),
  code: z.string().min(1).max(2000),
});

export function registerSpotifyRoutes(
  app: FastifyInstance,
  spotify: SpotifyService,
  lyrics: LyricsService,
  access: AccessService,
  auth: AuthMiddleware
): void {
  const host = { preHandler: auth.requireHost };

  app.get("/api/spotify", host, async (_request, reply) =>
    reply.send({ ok: true, data: spotify.status() })
  );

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
