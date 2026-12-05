/**
 * The shared screen: which account runs it, how the host steers it, and whether it is on.
 * Presence is held in memory; a screen that stops reporting counts as off.
 */
import {
  DEFAULT_SCREEN_STATE,
  type NowPlaying,
  type ScreenSnapshot,
  type ScreenState,
} from "../../../../src/domain/screen.js";
import { appError, err, ok, type Result } from "../../../framework/result.js";
import type { SqliteAuthStore } from "../../auth/infrastructure/sqliteAuthStore.js";
import type { RealtimeHub } from "../../realtime/wsHub.js";
import type { SqliteSettingsStore } from "../../setup/infrastructure/sqliteSettingsStore.js";

/** The screen reports every ten seconds. */
export const SCREEN_TTL_MS = 25_000;

export interface ScreenAccountEntry {
  id: string;
  displayName: string;
  username: string;
}

export type ScreenPatch = {
  [K in keyof Omit<ScreenState, "slideSeq">]?: ScreenState[K] | undefined;
} & { nextSlide?: boolean | undefined };

export class ScreenService {
  private seenAt: number | null = null;
  private watchedAt: number | null = null;
  private reading = false;
  private announced = "";

  constructor(
    private readonly settings: SqliteSettingsStore,
    private readonly auth: SqliteAuthStore,
    private readonly hub: RealtimeHub,
    private readonly now: () => number = Date.now,
    private readonly nowPlaying: () => NowPlaying | null = () => null,
    private readonly canQueue: () => boolean = () => false
  ) {}

  state(): ScreenState {
    return { ...DEFAULT_SCREEN_STATE, ...this.settings.getScreenState() };
  }

  snapshot(): ScreenSnapshot {
    const state = this.state();
    const online = this.seenAt !== null && this.now() - this.seenAt <= SCREEN_TTL_MS;
    return {
      state,
      online,
      speaking: online && this.reading && state.narration,
      // Only current while somebody is looking, because only then is it asked for.
      nowPlaying: this.isWatched() ? this.nowPlaying() : null,
      requestsOpen: state.requests && this.canQueue(),
    };
  }

  /** The television is on, or somebody has the living-room page open. */
  isWatched(): boolean {
    const recent = (at: number | null) => at !== null && this.now() - at <= SCREEN_TTL_MS;
    return recent(this.seenAt) || recent(this.watchedAt);
  }

  /** Somebody is on the living-room page; this does not make the television count as on. */
  watch(): void {
    this.watchedAt = this.now();
  }

  /** The hosts keep their full app, so only guests can be turned into the screen. */
  account(): { userId: string | null; users: ScreenAccountEntry[] } {
    const users = this.auth
      .listUsers()
      .filter((user) => user.role !== "host")
      .map(({ id, displayName, username }) => ({ id, displayName, username }));
    const stored = this.settings.getScreenUserId();
    return { userId: users.some((u) => u.id === stored) ? stored : null, users };
  }

  setAccount(userId: string | null): Result<ReturnType<ScreenService["account"]>> {
    if (userId !== null && !this.account().users.some((u) => u.id === userId)) {
      return err(appError("NOT_FOUND", "screen.accountNotFound", "No such guest account", 404));
    }
    this.settings.setScreenUserId(userId);
    this.seenAt = null;
    this.publish();
    return ok(this.account());
  }

  steer({ nextSlide, ...patch }: ScreenPatch): ScreenSnapshot {
    const current = this.state();
    const defined = Object.fromEntries(
      Object.entries(patch).filter(([, value]) => value !== undefined)
    ) as Partial<ScreenState>;
    this.settings.setScreenState({
      ...current,
      ...defined,
      slideSeq: current.slideSeq + (nextSlide ? 1 : 0),
    });
    return this.publish();
  }

  heartbeat(reading: boolean): ScreenSnapshot {
    this.seenAt = this.now();
    this.reading = reading;
    return this.publishIfChanged();
  }

  /** Notices a screen that went quiet. */
  sweep(): void {
    this.publishIfChanged();
  }

  private publishIfChanged(): ScreenSnapshot {
    const snapshot = this.snapshot();
    return JSON.stringify(snapshot) === this.announced ? snapshot : this.publish();
  }

  private publish(): ScreenSnapshot {
    const snapshot = this.snapshot();
    this.announced = JSON.stringify(snapshot);
    this.hub.broadcastPlayer({ type: "screen.updated", payload: { screen: snapshot } });
    return snapshot;
  }
}
