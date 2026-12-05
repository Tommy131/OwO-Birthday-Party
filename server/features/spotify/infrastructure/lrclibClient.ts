/**
 * LRCLIB, a community lyrics database (https://lrclib.net/docs.txt). Only a song's title,
 * artist, album and length are sent; nothing about the party or its people.
 */
import { z } from "zod";

const API = "https://lrclib.net/api";
const TIMEOUT_MS = 8000;
/** Recordings of the same song may differ by a few seconds. */
const LENGTH_SLACK_S = 3;

const recordSchema = z.object({
  duration: z.number(),
  instrumental: z.boolean(),
  plainLyrics: z.string().nullable(),
  syncedLyrics: z.string().nullable(),
  /** Word timings, for the songs that have them. */
  lyricsfile: z.string().nullish(),
  hasWordSync: z.boolean().optional(),
});

export type LyricsRecord = z.infer<typeof recordSchema>;

export interface LyricsQuery {
  title: string;
  artist: string;
  album: string;
  durationMs: number;
}

export interface LyricsPort {
  /** `null` when the database has no such song. Throws when it cannot be asked. */
  find(query: LyricsQuery): Promise<LyricsRecord | null>;
}

export class LrclibClient implements LyricsPort {
  async find(query: LyricsQuery): Promise<LyricsRecord | null> {
    const seconds = Math.round(query.durationMs / 1000);
    const exact = await this.get("/get", {
      track_name: query.title,
      artist_name: query.artist,
      album_name: query.album,
      duration: String(seconds),
    });
    if (exact !== null) return recordSchema.parse(exact);

    // The album is often named differently, so look again by title and artist.
    const found = await this.get("/search", {
      track_name: query.title,
      artist_name: query.artist,
    });
    const close = z
      .array(recordSchema)
      .parse(found ?? [])
      .filter((record) => Math.abs(record.duration - seconds) <= LENGTH_SLACK_S);
    return (
      close.find((record) => record.hasWordSync) ??
      close.find((record) => record.syncedLyrics) ??
      close[0] ??
      null
    );
  }

  private async get(path: string, params: Record<string, string>): Promise<unknown> {
    const res = await fetch(`${API}${path}?${new URLSearchParams(params).toString()}`, {
      headers: { "User-Agent": "party-screen/1.0" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`LRCLIB HTTP ${res.status}`);
    return res.json();
  }
}
