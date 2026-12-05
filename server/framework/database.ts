import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { stripPlaceholderTranslations } from "../features/photo-wall/domain/photo.js";

export const CURRENT_SCHEMA_VERSION = 18;

export function openDatabase(databasePath: string): DatabaseSync {
  if (databasePath !== ":memory:") {
    const parent = path.dirname(path.resolve(databasePath));
    fs.mkdirSync(parent, { recursive: true });
  }
  const db = new DatabaseSync(databasePath);
  if (databasePath !== ":memory:") {
    db.exec("PRAGMA journal_mode = WAL;");
  }
  db.exec("PRAGMA foreign_keys = ON;");
  migrateDatabase(db);
  return db;
}

function ensureColumn(db: DatabaseSync, table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

/** Idempotent migration: copy legacy single-slot rows into room_game_sessions once. */
function migrateLegacyGameSessions(db: DatabaseSync): void {
  const existing = db.prepare("SELECT COUNT(*) AS count FROM room_game_sessions").get() as {
    count: number;
  };
  if (existing.count > 0) return;

  const insert = db.prepare(
    `INSERT OR IGNORE INTO room_game_sessions (game_id, room_id, kind, stage, state_json, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  for (const table of ["game_sessions", "side_game_sessions"] as const) {
    const rows = db
      .prepare(`SELECT room_id, state_json, updated_at FROM ${table}`)
      .all() as Array<{ room_id: string; state_json: string; updated_at: string }>;
    for (const row of rows) {
      try {
        const parsed = JSON.parse(row.state_json) as {
          gameId?: string;
          kind?: string;
          stage?: string;
        };
        if (parsed.gameId && parsed.kind && parsed.stage) {
          insert.run(
            parsed.gameId,
            row.room_id,
            parsed.kind,
            parsed.stage,
            row.state_json,
            row.updated_at
          );
        }
      } catch {
        // Ignore malformed legacy rows.
      }
    }
  }
}

/** Idempotent data fix: drop the suffix-only "translations" written before v8. */
function removePlaceholderTranslations(db: DatabaseSync): void {
  const rows = db
    .prepare("SELECT id, wish_original, wish_translations_json FROM photos")
    .all() as Array<{ id: string; wish_original: string; wish_translations_json: string }>;
  const update = db.prepare("UPDATE photos SET wish_translations_json = ? WHERE id = ?");
  for (const row of rows) {
    const cleaned = JSON.stringify(
      stripPlaceholderTranslations(row.wish_original, JSON.parse(row.wish_translations_json))
    );
    if (cleaned !== row.wish_translations_json) {
      update.run(cleaned, row.id);
    }
  }
}

export function migrateDatabase(db: DatabaseSync): void {
  const now = new Date().toISOString();

  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_meta (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      schema_version INTEGER NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      setup_completed INTEGER NOT NULL DEFAULT 0,
      first_user_only_admin INTEGER NOT NULL DEFAULT 1,
      room_creation_policy TEXT NOT NULL CHECK (room_creation_policy IN ('admin_only', 'all_members')) DEFAULT 'admin_only',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      sso_sub TEXT NOT NULL UNIQUE,
      username TEXT NOT NULL,
      display_name TEXT NOT NULL,
      email TEXT,
      role TEXT NOT NULL CHECK (role IN ('host', 'guest')),
      preferred_locale TEXT NOT NULL DEFAULT 'en',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS oidc_states (
      state TEXT PRIMARY KEY,
      nonce TEXT NOT NULL,
      code_verifier TEXT NOT NULL,
      return_to TEXT NOT NULL,
      invite_code TEXT,
      locale TEXT NOT NULL DEFAULT 'en',
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS invitations (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      host_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      event_title_json TEXT NOT NULL,
      event_time_utc TEXT NOT NULL,
      location TEXT NOT NULL,
      location_lat REAL,
      location_lng REAL,
      location_display_name TEXT,
      welcome_message_json TEXT NOT NULL,
      custom_note_html TEXT NOT NULL DEFAULT '',
      expires_at TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      schema_version INTEGER NOT NULL DEFAULT 3,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rsvps (
      id TEXT PRIMARY KEY,
      invitation_id TEXT NOT NULL REFERENCES invitations(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK (status IN ('attending', 'maybe', 'declined')),
      preferred_locale TEXT NOT NULL DEFAULT 'en',
      dietary_note TEXT NOT NULL DEFAULT '',
      wish_message TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      UNIQUE (invitation_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS rooms (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      host_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK (status IN ('open', 'closed')) DEFAULT 'open',
      schema_version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS room_members (
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      joined_at TEXT NOT NULL,
      PRIMARY KEY (room_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS photos (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      author_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      author_name TEXT NOT NULL,
      author_locale TEXT NOT NULL DEFAULT 'en',
      filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      natural_width INTEGER NOT NULL DEFAULT 600,
      natural_height INTEGER NOT NULL DEFAULT 450,
      caption_json TEXT NOT NULL,
      wish_original TEXT NOT NULL DEFAULT '',
      wish_translations_json TEXT NOT NULL,
      x REAL NOT NULL DEFAULT 80,
      y REAL NOT NULL DEFAULT 80,
      z_index INTEGER NOT NULL DEFAULT 1,
      tilt_deg REAL NOT NULL DEFAULT 0,
      taken_at_label TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS photo_reactions (
      photo_id TEXT NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reaction TEXT NOT NULL CHECK (reaction IN ('cake', 'party', 'heart', 'fire')),
      created_at TEXT NOT NULL,
      PRIMARY KEY (photo_id, user_id, reaction)
    );

    CREATE TABLE IF NOT EXISTS danmu_messages (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      author_name TEXT NOT NULL,
      locale TEXT NOT NULL DEFAULT 'en',
      text TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS party_game_sessions (
      room_id TEXT PRIMARY KEY REFERENCES rooms(id) ON DELETE CASCADE,
      active_game TEXT,
      state_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS game_sessions (
      room_id TEXT PRIMARY KEY REFERENCES rooms(id) ON DELETE CASCADE,
      state_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS side_game_sessions (
      room_id TEXT PRIMARY KEY REFERENCES rooms(id) ON DELETE CASCADE,
      state_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS room_game_sessions (
      game_id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      stage TEXT NOT NULL,
      state_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_room_game_sessions_room_id ON room_game_sessions(room_id);

    CREATE TABLE IF NOT EXISTS room_removed_members (
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      removed_at TEXT NOT NULL,
      PRIMARY KEY (room_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS spotify_queue_items (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      spotify_type TEXT NOT NULL CHECK (spotify_type IN ('track', 'album', 'playlist')),
      spotify_id TEXT NOT NULL,
      spotify_url TEXT NOT NULL,
      embed_url TEXT NOT NULL,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      thumbnail_url TEXT,
      note TEXT NOT NULL DEFAULT '',
      added_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      added_by_name TEXT NOT NULL,
      votes_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS spotify_room_sessions (
      room_id TEXT PRIMARY KEY REFERENCES rooms(id) ON DELETE CASCADE,
      session_url TEXT NOT NULL,
      session_kind TEXT NOT NULL CHECK (session_kind IN ('jam', 'playlist', 'album', 'track')),
      spotify_uri TEXT,
      label TEXT NOT NULL DEFAULT '',
      updated_by_name TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS player_tracks (
      id TEXT PRIMARY KEY,
      source TEXT NOT NULL CHECK (source IN ('upload', 'url')),
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      url TEXT NOT NULL,
      filename TEXT,
      mime_type TEXT,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      added_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      added_by_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- One row: the playback state shared by the whole instance.
    CREATE TABLE IF NOT EXISTS player_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      state_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- One answer sheet per guest and party; answers are validated against data/feedback.
    CREATE TABLE IF NOT EXISTS feedback_responses (
      id TEXT PRIMARY KEY,
      invitation_id TEXT NOT NULL REFERENCES invitations(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      anonymous INTEGER NOT NULL DEFAULT 0,
      answers_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (invitation_id, user_id)
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_rsvps_invitation_id ON rsvps(invitation_id);
    CREATE INDEX IF NOT EXISTS idx_room_members_room_id ON room_members(room_id);
    CREATE INDEX IF NOT EXISTS idx_photos_room_id ON photos(room_id);
    CREATE INDEX IF NOT EXISTS idx_danmu_room_id ON danmu_messages(room_id);
    CREATE INDEX IF NOT EXISTS idx_spotify_queue_room_id ON spotify_queue_items(room_id);

    CREATE TABLE IF NOT EXISTS game_artworks (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      room_code TEXT NOT NULL,
      game_id TEXT NOT NULL,
      game_kind TEXT NOT NULL,
      round_number INTEGER NOT NULL,
      step_index INTEGER NOT NULL DEFAULT 1,
      artist_user_id TEXT NOT NULL,
      artist_name TEXT NOT NULL,
      prompt_json TEXT,
      guess_text TEXT,
      guessed_by_name TEXT,
      solved INTEGER NOT NULL DEFAULT 0,
      strokes_json TEXT NOT NULL,
      width INTEGER NOT NULL DEFAULT 800,
      height INTEGER NOT NULL DEFAULT 600,
      file_rel_path TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (room_id, game_id, round_number, step_index)
    );

    CREATE INDEX IF NOT EXISTS idx_game_artworks_room_created ON game_artworks(room_id, created_at DESC);
  `);

  // Idempotent expand migration for existing invitations table
  db.exec(`
    CREATE TABLE IF NOT EXISTS quiz_questions (
      id TEXT PRIMARY KEY,
      position INTEGER NOT NULL,
      body_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  ensureColumn(db, "rsvps", "participation", "TEXT NOT NULL DEFAULT 'dinner'");
  ensureColumn(db, "invitations", "location_lat", "REAL");
  ensureColumn(db, "invitations", "location_lng", "REAL");
  ensureColumn(db, "invitations", "location_display_name", "TEXT");
  ensureColumn(db, "invitations", "custom_note_html", "TEXT NOT NULL DEFAULT ''");
  // v8 (expand only: an older release ignores these columns after a rollback)
  ensureColumn(db, "system_settings", "game_control_policy", "TEXT NOT NULL DEFAULT 'admin_only'");
  ensureColumn(db, "rooms", "cake_time_utc", "TEXT");
  // v9: the city is public, the cake time belongs to the whole party (rooms.cake_time_utc unused)
  ensureColumn(db, "invitations", "location_city", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "system_settings", "cake_time_utc", "TEXT");
  // v10: the address in every language, so each guest reads it in theirs
  ensureColumn(db, "invitations", "location_i18n", "TEXT");
  // v11: who may use the living-room screen besides the hosts
  ensureColumn(db, "system_settings", "tv_user_ids", "TEXT");
  // v12: the host opens the feedback form after the party
  ensureColumn(db, "system_settings", "feedback_open", "INTEGER NOT NULL DEFAULT 0");
  // v13: who the uploader tagged as being in the photo (feeds the icebreaker photo goals)
  ensureColumn(db, "photos", "participants_json", "TEXT NOT NULL DEFAULT '[]'");
  // v14: the profile picture the SSO provider sends (https URL only, shown in games and lobby)
  ensureColumn(db, "users", "avatar_url", "TEXT");
  // v16: the connected Spotify account (refresh token encrypted)
  db.exec(`
    CREATE TABLE IF NOT EXISTS spotify_link (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      refresh_token TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  // v16: the account that runs the television, and how the host has set it
  ensureColumn(db, "system_settings", "screen_user_id", "TEXT");
  ensureColumn(db, "system_settings", "screen_state", "TEXT");

  // v17: the Spotify app entered in the settings (client secret encrypted)
  ensureColumn(db, "system_settings", "spotify_client_id", "TEXT");
  ensureColumn(db, "system_settings", "spotify_client_secret", "TEXT");

  removePlaceholderTranslations(db);
  migrateLegacyGameSessions(db);

  const existingSettings = db
    .prepare("SELECT id FROM system_settings WHERE id = 1")
    .get() as { id: number } | undefined;
  if (!existingSettings) {
    db.prepare(
      `INSERT INTO system_settings (id, setup_completed, first_user_only_admin, room_creation_policy, updated_at)
       VALUES (1, 0, 1, 'admin_only', ?)`
    ).run(now);
  }

  const existingMeta = db
    .prepare("SELECT schema_version FROM schema_meta WHERE id = 1")
    .get() as { schema_version: number } | undefined;
  if (!existingMeta) {
    db.prepare("INSERT INTO schema_meta (id, schema_version, updated_at) VALUES (1, ?, ?)").run(
      CURRENT_SCHEMA_VERSION,
      now
    );
  } else if (existingMeta.schema_version < CURRENT_SCHEMA_VERSION) {
    db.prepare("UPDATE schema_meta SET schema_version = ?, updated_at = ? WHERE id = 1").run(
      CURRENT_SCHEMA_VERSION,
      now
    );
  }
}
