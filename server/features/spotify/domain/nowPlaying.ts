/** Reads Spotify's "currently playing" reply into what the screen shows. Pure. */
import { z } from "zod";
import type { NowPlaying, SpotifySearchResult } from "../../../../src/domain/screen.js";

const httpsUrl = z.string().url().startsWith("https://");

const replySchema = z.object({
  is_playing: z.boolean(),
  progress_ms: z.number().nullable(),
  item: z
    .object({
      id: z.string().nullish(),
      name: z.string(),
      duration_ms: z.number(),
      artists: z.array(z.object({ name: z.string() })),
      album: z.object({ name: z.string(), images: z.array(z.object({ url: httpsUrl })) }),
      external_urls: z.object({ spotify: httpsUrl.optional() }).optional(),
    })
    .nullable(),
});

/** `null` for anything that is not a track (nothing selected, advert, episode). */
export function parseNowPlaying(raw: unknown, nowMs: number): NowPlaying | null {
  const parsed = replySchema.safeParse(raw);
  if (!parsed.success || !parsed.data.item) return null;
  const { item, progress_ms: progress, is_playing: playing } = parsed.data;
  const firstArtist = item.artists[0]?.name ?? "";
  return {
    // Local files have no Spotify id.
    trackId: item.id ?? `${item.name}|${firstArtist}|${item.duration_ms}`,
    firstArtist,
    title: item.name,
    artists: item.artists.map((artist) => artist.name).join(", "),
    album: item.album.name,
    // Spotify lists the largest cover first.
    imageUrl: item.album.images[0]?.url ?? null,
    url: item.external_urls?.spotify ?? null,
    progressMs: progress ?? 0,
    durationMs: item.duration_ms,
    playing,
    fetchedAtMs: nowMs,
  };
}

const searchSchema = z.object({
  tracks: z.object({
    items: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        duration_ms: z.number(),
        artists: z.array(z.object({ name: z.string() })),
        album: z.object({ images: z.array(z.object({ url: httpsUrl })) }),
      })
    ),
  }),
});

export function parseSearch(raw: unknown): SpotifySearchResult[] {
  const parsed = searchSchema.safeParse(raw);
  if (!parsed.success) return [];
  return parsed.data.tracks.items.map((item) => ({
    trackId: item.id,
    title: item.name,
    artists: item.artists.map((artist) => artist.name).join(", "),
    // The smallest cover is enough for a list.
    imageUrl: item.album.images.at(-1)?.url ?? null,
    durationMs: item.duration_ms,
  }));
}
