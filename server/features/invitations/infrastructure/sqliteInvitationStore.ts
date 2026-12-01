import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { SupportedLocale } from "../../auth/domain/types.js";
import type {
  InvitationEntity,
  LocalizedTextMap,
  RsvpRecord,
  ParticipationSummary,
  RsvpParticipation,
  RsvpStatus,
} from "../domain/invitation.js";

interface InvitationRow {
  id: string;
  code: string;
  host_user_id: string;
  event_title_json: string;
  event_time_utc: string;
  location: string;
  location_lat: number | null;
  location_lng: number | null;
  location_display_name: string | null;
  location_city: string;
  location_i18n: string | null;
  welcome_message_json: string;
  custom_note_html: string;
  expires_at: string | null;
  is_active: number;
  schema_version: number;
  created_at: string;
}

interface RsvpJoinedRow {
  id: string;
  invitation_id: string;
  user_id: string;
  display_name: string;
  username: string;
  status: RsvpStatus;
  preferred_locale: SupportedLocale;
  participation: RsvpParticipation;
  dietary_note: string;
  wish_message: string;
  updated_at: string;
}

function mapInvitation(row: InvitationRow): InvitationEntity {
  return {
    id: row.id,
    code: row.code,
    hostUserId: row.host_user_id,
    eventTitle: JSON.parse(row.event_title_json) as LocalizedTextMap,
    eventTimeUtc: row.event_time_utc,
    location: row.location,
    locationLat: row.location_lat ?? null,
    locationLng: row.location_lng ?? null,
    locationDisplayName: row.location_display_name ?? null,
    locationCity: row.location_city ?? "",
    locationI18n: row.location_i18n
      ? (JSON.parse(row.location_i18n) as InvitationEntity["locationI18n"])
      : {},
    welcomeMessage: JSON.parse(row.welcome_message_json) as LocalizedTextMap,
    customNoteHtml: row.custom_note_html ?? "",
    expiresAt: row.expires_at,
    isActive: row.is_active === 1,
    schemaVersion: row.schema_version,
    createdAt: row.created_at,
  };
}

function mapRsvp(row: RsvpJoinedRow): RsvpRecord {
  return {
    id: row.id,
    invitationId: row.invitation_id,
    userId: row.user_id,
    displayName: row.display_name,
    username: row.username,
    status: row.status,
    preferredLocale: row.preferred_locale,
    participation: row.participation === "games_only" ? "games_only" : "dinner",
    dietaryNote: row.dietary_note,
    wishMessage: row.wish_message,
    updatedAt: row.updated_at,
  };
}

export class SqliteInvitationStore {
  constructor(private readonly db: DatabaseSync) {}

  createInvitation(input: {
    code: string;
    hostUserId: string;
    eventTitle: LocalizedTextMap;
    eventTimeUtc: string;
    location: string;
    locationLat: number | null;
    locationLng: number | null;
    locationDisplayName: string | null;
    locationCity: string;
    locationI18n: InvitationEntity["locationI18n"];
    welcomeMessage: LocalizedTextMap;
    customNoteHtml: string;
    expiresAt: string | null;
  }): InvitationEntity {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO invitations (
          id, code, host_user_id, event_title_json, event_time_utc, location,
          location_lat, location_lng, location_display_name, location_city, location_i18n,
          welcome_message_json, custom_note_html, expires_at, is_active, schema_version, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 3, ?)`
      )
      .run(
        id,
        input.code,
        input.hostUserId,
        JSON.stringify(input.eventTitle),
        input.eventTimeUtc,
        input.location,
        input.locationLat,
        input.locationLng,
        input.locationDisplayName,
        input.locationCity,
        JSON.stringify(input.locationI18n),
        JSON.stringify(input.welcomeMessage),
        input.customNoteHtml,
        input.expiresAt,
        now
      );

    const created = this.db
      .prepare("SELECT * FROM invitations WHERE id = ?")
      .get(id) as unknown as InvitationRow;
    return mapInvitation(created);
  }

  findByCode(code: string): InvitationEntity | null {
    const row = this.db
      .prepare("SELECT * FROM invitations WHERE code = ?")
      .get(code.trim().toUpperCase()) as unknown as InvitationRow | undefined;
    return row ? mapInvitation(row) : null;
  }

  /** Party dates of every invitation that is still live. */
  listActiveEventTimes(): string[] {
    const rows = this.db
      .prepare("SELECT event_time_utc FROM invitations WHERE is_active = 1")
      .all() as unknown as Array<{ event_time_utc: string }>;
    return rows.map((row) => row.event_time_utc);
  }

  listByHost(hostUserId: string): InvitationEntity[] {
    const rows = this.db
      .prepare("SELECT * FROM invitations WHERE host_user_id = ? ORDER BY created_at DESC")
      .all(hostUserId) as unknown as InvitationRow[];
    return rows.map(mapInvitation);
  }

  countRsvpSummary(invitationId: string): { attending: number; maybe: number; declined: number } {
    const rows = this.db
      .prepare("SELECT status, COUNT(*) as cnt FROM rsvps WHERE invitation_id = ? GROUP BY status")
      .all(invitationId) as Array<{ status: RsvpStatus; cnt: number }>;

    const summary = { attending: 0, maybe: 0, declined: 0 };
    for (const r of rows) {
      summary[r.status] = r.cnt;
    }
    return summary;
  }

  /** Among confirmed guests only: who comes for dinner and who only for the games. */
  countParticipation(invitationId: string): ParticipationSummary {
    const rows = this.db
      .prepare(
        `SELECT participation, COUNT(*) as cnt FROM rsvps
         WHERE invitation_id = ? AND status = 'attending' GROUP BY participation`
      )
      .all(invitationId) as Array<{ participation: string; cnt: number }>;
    const out: ParticipationSummary = { dinner: 0, gamesOnly: 0 };
    for (const r of rows) {
      if (r.participation === "games_only") out.gamesOnly += r.cnt;
      else out.dinner += r.cnt;
    }
    return out;
  }

  upsertRsvp(input: {
    invitationId: string;
    userId: string;
    status: RsvpStatus;
    participation: RsvpParticipation;
    preferredLocale: SupportedLocale;
    dietaryNote: string;
    wishMessage: string;
  }): RsvpRecord {
    const now = new Date().toISOString();
    const existing = this.db
      .prepare("SELECT id FROM rsvps WHERE invitation_id = ? AND user_id = ?")
      .get(input.invitationId, input.userId) as { id: string } | undefined;

    if (existing) {
      this.db
        .prepare(
          `UPDATE rsvps
           SET status = ?, participation = ?, preferred_locale = ?, dietary_note = ?, wish_message = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          input.status,
          input.participation,
          input.preferredLocale,
          input.dietaryNote,
          input.wishMessage,
          now,
          existing.id
        );
    } else {
      const id = randomUUID();
      this.db
        .prepare(
          `INSERT INTO rsvps (id, invitation_id, user_id, status, participation, preferred_locale, dietary_note, wish_message, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          input.invitationId,
          input.userId,
          input.status,
          input.participation,
          input.preferredLocale,
          input.dietaryNote,
          input.wishMessage,
          now
        );
    }

    const row = this.db
      .prepare(
        `SELECT r.*, u.display_name, u.username
         FROM rsvps r
         JOIN users u ON u.id = r.user_id
         WHERE r.invitation_id = ? AND r.user_id = ?`
      )
      .get(input.invitationId, input.userId) as unknown as RsvpJoinedRow;
    return mapRsvp(row);
  }

  findUserRsvp(invitationId: string, userId: string): RsvpRecord | null {
    const row = this.db
      .prepare(
        `SELECT r.*, u.display_name, u.username
         FROM rsvps r
         JOIN users u ON u.id = r.user_id
         WHERE r.invitation_id = ? AND r.user_id = ?`
      )
      .get(invitationId, userId) as unknown as RsvpJoinedRow | undefined;
    return row ? mapRsvp(row) : null;
  }

  listRsvpsForInvitation(invitationId: string): RsvpRecord[] {
    const rows = this.db
      .prepare(
        `SELECT r.*, u.display_name, u.username
         FROM rsvps r
         JOIN users u ON u.id = r.user_id
         WHERE r.invitation_id = ?
         ORDER BY r.updated_at DESC`
      )
      .all(invitationId) as unknown as RsvpJoinedRow[];
    return rows.map(mapRsvp);
  }

  deleteInvitation(id: string, hostUserId: string): boolean {
    const res = this.db
      .prepare("DELETE FROM invitations WHERE id = ? AND host_user_id = ?")
      .run(id, hostUserId);
    return Number(res.changes) > 0;
  }
}
