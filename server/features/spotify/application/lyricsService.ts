/**
 * Lyrics for the song on the screen, asked only when the screen wants them. Kept in memory for
 * the evening; nothing is written to disk.
 */
import type { NowPlaying, TrackLyrics } from "../../../../src/domain/screen.js";
import type { Logger } from "../../../framework/logger.js";
import { parsePlainLyrics, parseSyncedLyrics } from "../domain/lyrics.js";
import { parseWordLyrics } from "../domain/wordLyrics.js";
import type { LyricsPort } from "../infrastructure/lrclibClient.js";

const KEPT_SONGS = 100;
const RETRY_AFTER_MS = 60_000;

export class LyricsService {
  private readonly cache = new Map<string, Promise<TrackLyrics>>();

  constructor(
    private readonly port: LyricsPort,
    private readonly logger: Logger
  ) {}

  forTrack(track: NowPlaying): Promise<TrackLyrics> {
    const cached = this.cache.get(track.trackId);
    if (cached) return cached;
    const request = this.load(track);
    this.cache.set(track.trackId, request);
    if (this.cache.size > KEPT_SONGS) this.cache.delete(this.cache.keys().next().value!);
    return request;
  }

  private async load(track: NowPlaying): Promise<TrackLyrics> {
    const none: TrackLyrics = { trackId: track.trackId, synced: false, lines: [] };
    try {
      const record = await this.port.find({
        title: track.title,
        artist: track.firstArtist,
        album: track.album,
        durationMs: track.durationMs,
      });
      if (!record || record.instrumental) return none;
      const timedWords = record.lyricsfile ? parseWordLyrics(record.lyricsfile) : [];
      if (timedWords.length > 0) return { ...none, synced: true, lines: timedWords };
      const synced = record.syncedLyrics ? parseSyncedLyrics(record.syncedLyrics) : [];
      if (synced.length > 0) return { ...none, synced: true, lines: synced };
      return { ...none, lines: parsePlainLyrics(record.plainLyrics ?? "") };
    } catch (error) {
      this.logger.warn("Lyrics could not be loaded", {
        reason: error instanceof Error ? error.message : String(error),
      });
      // Ask again later, not on every request.
      setTimeout(() => this.cache.delete(track.trackId), RETRY_AFTER_MS).unref();
      return none;
    }
  }
}
