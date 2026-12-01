import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type {
  AuthUser,
  OidcStateRecord,
  SessionRecord,
  SupportedLocale,
  UserRole,
} from "../domain/types.js";

interface UserRow {
  id: string;
  sso_sub: string;
  username: string;
  display_name: string;
  email: string | null;
  avatar_url?: string | null;
  role: UserRole;
  preferred_locale: SupportedLocale;
  created_at: string;
  updated_at: string;
}

interface SessionRow {
  id: string;
  user_id: string;
  expires_at: string;
  created_at: string;
}

interface OidcStateRow {
  state: string;
  nonce: string;
  code_verifier: string;
  return_to: string;
  invite_code: string | null;
  locale: SupportedLocale;
  expires_at: string;
}

function mapUser(row: UserRow): AuthUser {
  return {
    id: row.id,
    ssoSub: row.sso_sub,
    username: row.username,
    displayName: row.display_name,
    email: row.email,
    avatarUrl: row.avatar_url ?? null,
    role: row.role,
    preferredLocale: row.preferred_locale,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class SqliteAuthStore {
  constructor(private readonly db: DatabaseSync) {}

  saveOidcState(record: OidcStateRecord): void {
    this.db
      .prepare(
        `INSERT INTO oidc_states (state, nonce, code_verifier, return_to, invite_code, locale, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        record.state,
        record.nonce,
        record.codeVerifier,
        record.returnTo,
        record.inviteCode,
        record.locale,
        record.expiresAt
      );
  }

  consumeOidcState(state: string): OidcStateRecord | null {
    const row = this.db
      .prepare(
        `SELECT state, nonce, code_verifier, return_to, invite_code, locale, expires_at
         FROM oidc_states WHERE state = ?`
      )
      .get(state) as OidcStateRow | undefined;

    if (!row) {
      return null;
    }

    // One-time use: delete immediately on read to prevent replay attacks
    this.db.prepare("DELETE FROM oidc_states WHERE state = ?").run(state);

    if (Date.parse(row.expires_at) <= Date.now()) {
      return null;
    }

    return {
      state: row.state,
      nonce: row.nonce,
      codeVerifier: row.code_verifier,
      returnTo: row.return_to,
      inviteCode: row.invite_code,
      locale: row.locale,
      expiresAt: row.expires_at,
    };
  }

  listUsers(): AuthUser[] {
    const rows = this.db
      .prepare("SELECT * FROM users ORDER BY display_name COLLATE NOCASE")
      .all() as unknown as UserRow[];
    return rows.map(mapUser);
  }

  /** The picture address the SSO sent for this user, if any. */
  getAvatarSource(userId: string): string | null {
    const row = this.db.prepare("SELECT avatar_url FROM users WHERE id = ?").get(userId) as
      | { avatar_url: string | null }
      | undefined;
    return row?.avatar_url ?? null;
  }

  countUsers(): number {
    const row = this.db.prepare("SELECT COUNT(*) as total FROM users").get() as { total: number };
    return row.total;
  }

  upsertUserFromSso(input: {
    ssoSub: string;
    username: string;
    displayName: string;
    email: string | null;
    avatarUrl?: string | null | undefined;
    roleIfNewOrWhitelisted: UserRole;
    isWhitelistedHost: boolean;
    preferredLocale: SupportedLocale;
  }): AuthUser {
    const now = new Date().toISOString();
    const existing = this.db
      .prepare("SELECT * FROM users WHERE sso_sub = ?")
      .get(input.ssoSub) as UserRow | undefined;

    if (existing) {
      const nextRole: UserRole = input.isWhitelistedHost ? "host" : existing.role;
      this.db
        .prepare(
          `UPDATE users
           SET username = ?, display_name = ?, email = ?, avatar_url = ?, role = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          input.username,
          input.displayName,
          input.email,
          input.avatarUrl ?? null,
          nextRole,
          now,
          existing.id
        );

      const updated = this.db
        .prepare("SELECT * FROM users WHERE id = ?")
        .get(existing.id) as unknown as UserRow;
      return mapUser(updated);
    }

    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO users (id, sso_sub, username, display_name, email, avatar_url, role, preferred_locale, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.ssoSub,
        input.username,
        input.displayName,
        input.email,
        input.avatarUrl ?? null,
        input.roleIfNewOrWhitelisted,
        input.preferredLocale,
        now,
        now
      );

    const created = this.db.prepare("SELECT * FROM users WHERE id = ?").get(id) as unknown as UserRow;
    return mapUser(created);
  }

  updatePreferredLocale(userId: string, locale: SupportedLocale): AuthUser | null {
    const now = new Date().toISOString();
    this.db
      .prepare("UPDATE users SET preferred_locale = ?, updated_at = ? WHERE id = ?")
      .run(locale, now, userId);
    const row = this.db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as
      | UserRow
      | undefined;
    return row ? mapUser(row) : null;
  }

  createSession(userId: string, ttlSeconds: number): SessionRecord {
    const id = randomUUID();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlSeconds * 1000).toISOString();
    const createdAt = now.toISOString();
    this.db
      .prepare("INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
      .run(id, userId, expiresAt, createdAt);
    return { id, userId, expiresAt, createdAt };
  }

  findValidSessionUser(sessionId: string): AuthUser | null {
    const row = this.db
      .prepare("SELECT id, user_id, expires_at, created_at FROM sessions WHERE id = ?")
      .get(sessionId) as SessionRow | undefined;

    if (!row) {
      return null;
    }

    if (Date.parse(row.expires_at) <= Date.now()) {
      this.db.prepare("DELETE FROM sessions WHERE id = ?").run(sessionId);
      return null;
    }

    const user = this.db.prepare("SELECT * FROM users WHERE id = ?").get(row.user_id) as
      | UserRow
      | undefined;
    return user ? mapUser(user) : null;
  }

  purgeExpired(nowIso = new Date().toISOString()): void {
    this.db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(nowIso);
    this.db.prepare("DELETE FROM oidc_states WHERE expires_at <= ?").run(nowIso);
  }

  deleteSession(sessionId: string): void {
    this.db.prepare("DELETE FROM sessions WHERE id = ?").run(sessionId);
  }
}
