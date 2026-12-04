/** Reads Spotify's "currently playing" reply into what the screen shows. Pure. */
import { z } from "zod";
import type { NowPlaying } from "../../../../src/domain/screen.js";

const httpsUrl = z.string().url().startsWith("https://");

const replySchema = z.object({
  is_playing: z.boolean(),
  progress_ms: z.number().nullable(),
  item: z
    .object({
      name: z.string(),
      duration_ms: z.number(),
      artists: z.array(z.object({ name: z.string() })),
      album: z.object({ name: z.string(), images: z.array(z.object({ url: httpsUrl })) }),
      external_urls: z.object({ spotify: httpsUrl.optional() }).optional(),
    })
    .nullable(),
});

/** `null` for anything that is not a track playing right now (paused, advert, episode). */
export function parseNowPlaying(raw: unknown, nowMs: number): NowPlaying | null {
  const parsed = replySchema.safeParse(raw);
  if (!parsed.success || !parsed.data.is_playing || !parsed.data.item) return null;
  const { item, progress_ms: progress } = parsed.data;
  return {
    title: item.name,
    artists: item.artists.map((artist) => artist.name).join(", "),
    album: item.album.name,
    // Spotify lists the largest cover first.
    imageUrl: item.album.images[0]?.url ?? null,
    url: item.external_urls?.spotify ?? null,
    progressMs: progress ?? 0,
    durationMs: item.duration_ms,
    fetchedAtMs: nowMs,
  };
}
