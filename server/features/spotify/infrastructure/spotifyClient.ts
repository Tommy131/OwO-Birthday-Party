/**
 * The two Spotify hosts this app talks to, and nothing else. Tokens are never logged or put into
 * error messages.
 */
import { z } from "zod";
import type { AppConfig } from "../../../framework/config.js";

const ACCOUNTS = "https://accounts.spotify.com";
const API = "https://api.spotify.com/v1";
const TIMEOUT_MS = 8000;

/** Reading what plays is all this app may do. */
export const SPOTIFY_SCOPE = "user-read-currently-playing";

const tokenSchema = z.object({
  access_token: z.string(),
  expires_in: z.number(),
  refresh_token: z.string().optional(),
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
}

export class SpotifyClient implements SpotifyPort {
  constructor(private readonly config: AppConfig) {}

  authorizeUrl(state: string, redirectUri: string): string {
    const params = new URLSearchParams({
      response_type: "code",
      client_id: this.config.spotifyClientId,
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

  private async token(body: Record<string, string>): Promise<SpotifyTokens> {
    const basic = Buffer.from(
      `${this.config.spotifyClientId}:${this.config.spotifyClientSecret}`
    ).toString("base64");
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
