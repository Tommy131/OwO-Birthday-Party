/**
 * Connects the host's Spotify account and, while somebody is watching, keeps track of the song
 * that plays there. The only thing it can change is adding a song to the queue.
 */
import { randomBytes } from "node:crypto";
import type {
  NowPlaying,
  SpotifyAppSettings,
  SpotifyStatus,
} from "../../../../src/domain/screen.js";
import type { Logger } from "../../../framework/logger.js";
import { parseNowPlaying } from "../domain/nowPlaying.js";
import {
  QUEUE_SCOPE,
  SpotifyError,
  type SpotifyPort,
  type SpotifyTokens,
} from "../infrastructure/spotifyClient.js";
import type { SpotifyCredentialsStore } from "../infrastructure/spotifyCredentialsStore.js";
import type { SpotifyLinkStore } from "../infrastructure/spotifyLinkStore.js";

const STATE_TTL_MS = 10 * 60_000;
const REMEMBERED_REQUESTS = 200;

export interface SpotifyDeps {
  client: SpotifyPort;
  store: SpotifyLinkStore;
  credentials: SpotifyCredentialsStore;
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
  private scope = "";
  /** Track id → who asked for it. */
  private readonly requestedBy = new Map<string, string>();
  private readonly now: () => number;

  constructor(private readonly deps: SpotifyDeps) {
    this.now = deps.now ?? Date.now;
  }

  private configured(): boolean {
    const { clientId, clientSecret } = this.deps.credentials.current();
    return Boolean(clientId && clientSecret);
  }

  /** What the settings page may know about the app; the secret itself never leaves. */
  appSettings(): SpotifyAppSettings {
    const saved = this.deps.credentials.saved();
    const { clientId, clientSecret } = this.deps.credentials.current();
    return {
      clientId,
      secretSet: Boolean(clientSecret),
      source: saved ? "settings" : clientId || clientSecret ? "environment" : "none",
      redirectUri: this.deps.redirectUri,
    };
  }

  /**
   * Stores another app. An empty secret keeps the saved one, which only works for the same client
   * id; returns `false` when a secret is needed.
   */
  saveApp(clientId: string, clientSecret: string): boolean {
    const saved = this.deps.credentials.saved();
    const secret = clientSecret || (saved?.clientId === clientId ? saved.clientSecret : "");
    if (!secret) return false;
    this.changeApp(() => this.deps.credentials.save({ clientId, clientSecret: secret }));
    return true;
  }

  clearApp(): void {
    this.changeApp(() => this.deps.credentials.clear());
  }

  /** A connected account belongs to one app, so another client id ends the connection. */
  private changeApp(change: () => void): void {
    const before = this.deps.credentials.current().clientId;
    change();
    this.states.clear();
    this.access = null;
    this.problem = null;
    this.waitUntil = 0;
    if (this.deps.credentials.current().clientId !== before) this.disconnect();
  }

  status(): SpotifyStatus {
    const configured = this.configured();
    const connected = configured && this.deps.store.load() !== null;
    return {
      configured,
      connected,
      problem: this.problem,
      canQueue: connected && this.canQueue(),
    };
  }

  canQueue(): boolean {
    return this.scope.split(" ").includes(QUEUE_SCOPE);
  }

  nowPlaying(): NowPlaying | null {
    if (!this.current) return null;
    const requestedBy = this.requestedBy.get(this.current.trackId) ?? null;
    return { ...this.current, requestedBy };
  }

  remember(trackId: string, name: string): void {
    this.requestedBy.set(trackId, name);
    if (this.requestedBy.size > REMEMBERED_REQUESTS) {
      this.requestedBy.delete(this.requestedBy.keys().next().value!);
    }
  }

  /** Runs one call for another service with a fresh token; the token never leaves this class. */
  async withToken<T>(call: (client: SpotifyPort, token: string) => Promise<T>): Promise<T> {
    const token = await this.accessToken();
    if (!token) throw new SpotifyError(401, false);
    return call(this.deps.client, token);
  }

  /** Where to send the host to allow access; `null` when the app has no Spotify credentials. */
  authorizeUrl(userId: string): string | null {
    if (!this.configured()) return null;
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
      this.keep(tokens);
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
    this.scope = "";
  }

  /** One look at what plays. Never throws. */
  async poll(): Promise<void> {
    if (this.polling || !this.configured() || this.now() < this.waitUntil) return;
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
    this.keep(tokens);
    return tokens.access_token;
  }

  private keep(tokens: SpotifyTokens): void {
    if (tokens.scope !== undefined) this.scope = tokens.scope;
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
