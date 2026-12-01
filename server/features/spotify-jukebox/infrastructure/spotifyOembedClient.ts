import type { Logger } from "../../../framework/logger.js";
import type { SpotifyMetadataPort, SpotifyResolvedMetadata } from "../domain/spotifyParser.js";

export class SpotifyOembedClient implements SpotifyMetadataPort {
  constructor(private readonly logger: Logger) {}

  async resolve(canonicalSpotifyUrl: string): Promise<SpotifyResolvedMetadata> {
    try {
      const endpoint = `https://open.spotify.com/oembed?url=${encodeURIComponent(canonicalSpotifyUrl)}`;
      const res = await fetch(endpoint, { signal: AbortSignal.timeout(3500) });
      if (!res.ok) {
        return { title: null, artist: null, thumbnailUrl: null };
      }
      const data = (await res.json()) as {
        title?: unknown;
        author_name?: unknown;
        thumbnail_url?: unknown;
      };
      return {
        title: typeof data.title === "string" && data.title.trim() ? data.title.trim() : null,
        artist:
          typeof data.author_name === "string" && data.author_name.trim()
            ? data.author_name.trim()
            : null,
        thumbnailUrl:
          typeof data.thumbnail_url === "string" && data.thumbnail_url.startsWith("https://")
            ? data.thumbnail_url
            : null,
      };
    } catch (error) {
      this.logger.warn("Spotify oEmbed metadata lookup failed; using provided/default metadata", {
        reason: error instanceof Error ? error.message : String(error),
      });
      return { title: null, artist: null, thumbnailUrl: null };
    }
  }
}
