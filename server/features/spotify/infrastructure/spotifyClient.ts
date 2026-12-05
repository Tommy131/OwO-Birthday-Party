/**
 * The two Spotify hosts this app talks to, and nothing else. Tokens are never logged or put into
 * error messages.
 */
import { z } from "zod";
import type { SpotifyAppCredentials } from "./spotifyCredentialsStore.js";

const ACCOUNTS = "https://accounts.spotify.com";
const API = "https://api.spotify.com/v1";
const TIMEOUT_MS = 8000;

/** Needed to add a song to the queue. */
export const QUEUE_SCOPE = "user-modify-playback-state";
/** Reading what plays and adding to the queue; nothing else is ever asked for or used. */
export const SPOTIFY_SCOPE = `user-read-currently-playing ${QUEUE_SCOPE}`;

const tokenSchema = z.object({
  access_token: z.string(),
  expires_in: z.number(),
  refresh_token: z.string().optional(),
  scope: z.string().optional(),
});

export type SpotifyTokens = z.infer<typeof tokenSchema>;

export class SpotifyError extends Error {
  constructor(
    readonly status: number,
    /** The refresh token no longer works: the host has to connect again. */
    readonly revoked: boolean,
    readonly retryAfterMs = 0
  ) {
    super(`Spotify HTTP ${status}`);
  }
}

export interface SpotifyPort {
  authorizeUrl(state: string, redirectUri: string): string;
  exchangeCode(code: string, redirectUri: string): Promise<SpotifyTokens>;
  refresh(refreshToken: string): Promise<SpotifyTokens>;
  /** The raw reply, or `null` when nothing is playing. */
  currentlyPlaying(accessToken: string): Promise<unknown>;
  /** The raw reply of a track search. */
  search(accessToken: string, query: string): Promise<unknown>;
  queue(accessToken: string, uri: string): Promise<void>;
}

export class SpotifyClient implements SpotifyPort {
  /** Read on every call: the host can change the app while the server runs. */
  constructor(private readonly credentials: () => SpotifyAppCredentials) {}

  authorizeUrl(state: string, redirectUri: string): string {
    const params = new URLSearchParams({
      response_type: "code",
      client_id: this.credentials().clientId,
      scope: SPOTIFY_SCOPE,
      redirect_uri: redirectUri,
      state,
    });
    return `${ACCOUNTS}/authorize?${params.toString()}`;
  }

  exchangeCode(code: string, redirectUri: string): Promise<SpotifyTokens> {
    return this.token({ grant_type: "authorization_code", code, redirect_uri: redirectUri });
  }

  refresh(refreshToken: string): Promise<SpotifyTokens> {
    return this.token({ grant_type: "refresh_token", refresh_token: refreshToken });
  }

  async currentlyPlaying(accessToken: string): Promise<unknown> {
    const res = await fetch(`${API}/me/player/currently-playing`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status === 204) return null;
    if (!res.ok) {
      const retry = Number(res.headers.get("retry-after") ?? 0) * 1000;
      throw new SpotifyError(res.status, false, retry);
    }
    return res.json();
  }

  async search(accessToken: string, query: string): Promise<unknown> {
    const params = new URLSearchParams({ q: query, type: "track", limit: "8" });
    const res = await fetch(`${API}/search?${params.toString()}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new SpotifyError(res.status, false);
    return res.json();
  }

  async queue(accessToken: string, uri: string): Promise<void> {
    const res = await fetch(`${API}/me/player/queue?${new URLSearchParams({ uri }).toString()}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new SpotifyError(res.status, false);
  }

  private async token(body: Record<string, string>): Promise<SpotifyTokens> {
    const { clientId, clientSecret } = this.credentials();
    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
    const res = await fetch(`${ACCOUNTS}/api/token`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      const reply = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new SpotifyError(res.status, reply?.error === "invalid_grant");
    }
    return tokenSchema.parse(await res.json());
  }
}
