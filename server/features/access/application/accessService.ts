import type { AuthUser } from "../../auth/domain/types.js";
import type { SqliteAuthStore } from "../../auth/infrastructure/sqliteAuthStore.js";
import type { SqliteInvitationStore } from "../../invitations/infrastructure/sqliteInvitationStore.js";
import type { SqliteSettingsStore } from "../../setup/infrastructure/sqliteSettingsStore.js";
import { evaluatePartyAccess, type PartyAccess } from "../domain/partyAccess.js";

export interface AccessSummary extends PartyAccess {
  /** Whether *this* user may use the photo wall and the games right now. */
  partyOpen: boolean;
  canUseTv: boolean;
  /** This account is the television itself: it gets the full-screen view and nothing else. */
  isScreen: boolean;
}

export interface TvUserEntry {
  id: string;
  displayName: string;
  username: string;
  allowed: boolean;
}

export class AccessService {
  constructor(
    private readonly invitations: SqliteInvitationStore,
    private readonly settings: SqliteSettingsStore,
    private readonly auth: SqliteAuthStore
  ) {}

  partyAccess(nowMs: number = Date.now()): PartyAccess {
    return evaluatePartyAccess(this.invitations.listActiveEventTimes(), nowMs);
  }

  /** The host is never locked out of the party spaces. */
  canUsePartySpaces(user: AuthUser, nowMs: number = Date.now()): boolean {
    return user.role === "host" || this.partyAccess(nowMs).open;
  }

  /** The living-room screen: administrators and the guests they named. */
  canUseTv(user: AuthUser): boolean {
    return (
      user.role === "host" ||
      this.isScreen(user) ||
      this.settings.getTvUserIds().includes(user.id)
    );
  }

  isScreen(user: AuthUser): boolean {
    return user.role !== "host" && this.settings.getScreenUserId() === user.id;
  }

  summaryFor(user: AuthUser, nowMs: number = Date.now()): AccessSummary {
    const access = this.partyAccess(nowMs);
    return {
      ...access,
      partyOpen: user.role === "host" || access.open,
      canUseTv: this.canUseTv(user),
      isScreen: this.isScreen(user),
    };
  }

  listTvUsers(): TvUserEntry[] {
    const allowed = new Set(this.settings.getTvUserIds());
    return this.auth
      .listUsers()
      .filter((u) => u.role !== "host")
      .map((u) => ({
        id: u.id,
        displayName: u.displayName,
        username: u.username,
        allowed: allowed.has(u.id),
      }));
  }

  /** Only existing non-host users can be named; anything else is dropped. */
  setTvUsers(userIds: readonly string[]): TvUserEntry[] {
    const known = new Set(this.auth.listUsers().filter((u) => u.role !== "host").map((u) => u.id));
    this.settings.setTvUserIds([...new Set(userIds)].filter((id) => known.has(id)));
    return this.listTvUsers();
  }
}
