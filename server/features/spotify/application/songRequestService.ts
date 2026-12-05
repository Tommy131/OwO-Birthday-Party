/**
 * Guests search Spotify and put a song into the host's queue. Nothing else can be controlled,
 * and who asked for what is only remembered for the evening, in memory.
 */
import type { SpotifySearchResult } from "../../../../src/domain/screen.js";
import { RateLimiter } from "../../../framework/rateLimiter.js";
import { appError, err, ok, type Result } from "../../../framework/result.js";
import type { AuthUser } from "../../auth/domain/types.js";
import { parseSearch } from "../domain/nowPlaying.js";
import { SpotifyError } from "../infrastructure/spotifyClient.js";
import type { SpotifyService } from "./spotifyService.js";

const MINUTE_MS = 60_000;
/** Songs one guest may add within ten minutes. */
export const REQUESTS_PER_WINDOW = 3;

const closed = () =>
  err(appError("FORBIDDEN", "songs.closed", "Song requests are closed", 403));

export class SongRequestService {
  private readonly requests = new RateLimiter(REQUESTS_PER_WINDOW, 10 * MINUTE_MS);
  private readonly searches = new RateLimiter(20, MINUTE_MS);

  constructor(
    private readonly spotify: SpotifyService,
    /** The host's switch on the remote control. */
    private readonly isOpen: () => boolean
  ) {}

  async search(user: AuthUser, query: string): Promise<Result<SpotifySearchResult[]>> {
    if (!this.isOpen()) return closed();
    if (!this.searches.allow(user.id)) {
      return err(appError("RATE_LIMITED", "songs.slowDown", "Too many searches", 429));
    }
    try {
      const raw = await this.spotify.withToken((client, token) => client.search(token, query));
      return ok(parseSearch(raw));
    } catch (error) {
      return this.failure(error);
    }
  }

  async request(user: AuthUser, trackId: string): Promise<Result<{ queued: true }>> {
    if (!this.isOpen()) return closed();
    if (user.role !== "host" && !this.requests.allow(user.id)) {
      return err(appError("RATE_LIMITED", "songs.limit", "Request limit reached", 429));
    }
    try {
      await this.spotify.withToken((client, token) =>
        client.queue(token, `spotify:track:${trackId}`)
      );
    } catch (error) {
      return this.failure(error);
    }
    this.spotify.remember(trackId, user.displayName);
    return ok({ queued: true });
  }

  private failure(error: unknown) {
    if (error instanceof SpotifyError) {
      // No device is playing, so there is no queue to add to.
      if (error.status === 404) {
        return err(appError("CONFLICT", "songs.noDevice", "Nothing is playing", 409));
      }
      if (error.status === 401 || error.status === 403) {
        return err(appError("FORBIDDEN", "songs.notAllowed", "Spotify refused", 403));
      }
    }
    return err(appError("INTERNAL_ERROR", "songs.failed", "Spotify could not be reached", 502));
  }
}
