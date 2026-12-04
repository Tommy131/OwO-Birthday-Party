/**
 * Connects the host's Spotify account and, while the screen is on, keeps track of the song that
 * plays there. Read-only: nothing here can control playback.
 */
import { randomBytes } from "node:crypto";
import type { NowPlaying, SpotifyStatus } from "../../../../src/domain/screen.js";
import type { Logger } from "../../../framework/logger.js";
import { parseNowPlaying } from "../domain/nowPlaying.js";
import { SpotifyError, type SpotifyPort, type SpotifyTokens } from "../infrastructure/spotifyClient.js";
import type { SpotifyLinkStore } from "../infrastructure/spotifyLinkStore.js";

const STATE_TTL_MS = 10 * 60_000;

export interface SpotifyDeps {
  client: SpotifyPort;
  store: SpotifyLinkStore;
  configured: boolean;
  redirectUri: string;
  logger: Logger;
  now?: () => number;
}

export class SpotifyService {
  private readonly states = new Map<string, { userId: string; expiresAt: number }>();
  private access: { token: string; expiresAt: number } | null = null;
  private current: NowPlaying | null = null;
  private problem: SpotifyStatus["problem"] = null;
  private waitUntil = 0;
  private polling = false;
  private readonly now: () => number;

  constructor(private readonly deps: SpotifyDeps) {
    this.now = deps.now ?? Date.now;
  }

  status(): SpotifyStatus {
    return {
      configured: this.deps.configured,
      connected: this.deps.configured && this.deps.store.load() !== null,
      problem: this.problem,
    };
  }

  nowPlaying(): NowPlaying | null {
    return this.current;
  }

  /** Where to send the host to allow access; `null` when the app has no Spotify credentials. */
  authorizeUrl(userId: string): string | null {
    if (!this.deps.configured) return null;
    for (const [key, value] of this.states) {
      if (value.expiresAt <= this.now()) this.states.delete(key);
    }
    const state = randomBytes(24).toString("base64url");
    this.states.set(state, { userId, expiresAt: this.now() + STATE_TTL_MS });
    return this.deps.client.authorizeUrl(state, this.deps.redirectUri);
  }

  /** The way back from Spotify. The state must be one this very host asked for, used once. */
  async connect(userId: string, state: string, code: string): Promise<boolean> {
    const expected = this.states.get(state);
    this.states.delete(state);
    if (!expected || expected.userId !== userId || expected.expiresAt <= this.now()) return false;
    try {
      const tokens = await this.deps.client.exchangeCode(code, this.deps.redirectUri);
      if (!tokens.refresh_token) return false;
      this.deps.store.save(tokens.refresh_token);
      this.remember(tokens);
      this.problem = null;
      this.waitUntil = 0;
      return true;
    } catch (error) {
      this.warn("Spotify connection failed", error);
      return false;
    }
  }

  disconnect(): void {
    this.deps.store.clear();
    this.access = null;
    this.current = null;
    this.problem = null;
  }

  /** One look at what plays. Never throws. */
  async poll(): Promise<void> {
    if (this.polling || !this.deps.configured || this.now() < this.waitUntil) return;
    this.polling = true;
    try {
      const token = await this.accessToken();
      if (!token) {
        this.current = null;
        return;
      }
      this.current = parseNowPlaying(
        await this.deps.client.currentlyPlaying(token),
        this.now()
      );
      this.problem = null;
    } catch (error) {
      this.current = null;
      if (error instanceof SpotifyError) {
        if (error.revoked) this.deps.store.clear();
        if (error.status === 401) this.access = null;
        // 403: this account or app may not read playback (Spotify's development-mode rules).
        if (error.status === 403) this.problem = "forbidden";
        this.waitUntil = this.now() + (error.retryAfterMs || (error.status === 403 ? 60_000 : 0));
      }
      this.warn("Spotify could not be read", error);
    } finally {
      this.polling = false;
    }
  }

  private async accessToken(): Promise<string | null> {
    if (this.access && this.access.expiresAt > this.now()) return this.access.token;
    const refreshToken = this.deps.store.load();
    if (!refreshToken) return null;
    const tokens = await this.deps.client.refresh(refreshToken);
    if (tokens.refresh_token) this.deps.store.save(tokens.refresh_token);
    this.remember(tokens);
    return tokens.access_token;
  }

  private remember(tokens: SpotifyTokens): void {
    this.access = {
      token: tokens.access_token,
      expiresAt: this.now() + (tokens.expires_in - 60) * 1000,
    };
  }

  private warn(message: string, error: unknown): void {
    this.deps.logger.warn(message, {
      reason: error instanceof Error ? error.message : String(error),
    });
  }
}
