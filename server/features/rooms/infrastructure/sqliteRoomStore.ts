import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { SupportedLocale, UserRole } from "../../auth/domain/types.js";
import type { RoomEntity, RoomMemberView } from "../domain/room.js";

interface RoomRow {
  id: string;
  code: string;
  name: string;
  host_user_id: string;
  status: "open" | "closed";
  schema_version: number;
  created_at: string;
  cake_time_utc: string | null;
}

interface MemberJoinedRow {
  user_id: string;
  username: string;
  display_name: string;
  role: UserRole;
  preferred_locale: SupportedLocale;
  joined_at: string;
}

function mapRoom(row: RoomRow): RoomEntity {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    hostUserId: row.host_user_id,
    status: row.status,
    schemaVersion: row.schema_version,
    createdAt: row.created_at,
  };
}

export class SqliteRoomStore {
  constructor(private readonly db: DatabaseSync) {}

  createRoom(input: { code: string; name: string; hostUserId: string }): RoomEntity {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO rooms (id, code, name, host_user_id, status, schema_version, created_at)
         VALUES (?, ?, ?, ?, 'open', 1, ?)`
      )
      .run(id, input.code, input.name, input.hostUserId, now);

    this.addMember(id, input.hostUserId);
    const created = this.db.prepare("SELECT * FROM rooms WHERE id = ?").get(id) as unknown as RoomRow;
    return mapRoom(created);
  }

  findByCode(code: string): RoomEntity | null {
    const row = this.db
      .prepare("SELECT * FROM rooms WHERE code = ?")
      .get(code.trim().toUpperCase()) as RoomRow | undefined;
    return row ? mapRoom(row) : null;
  }

  /** Open rooms the user has not been removed from, newest first. */
  listOpenRooms(userId: string): RoomEntity[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM rooms
         WHERE status = 'open'
           AND id NOT IN (SELECT room_id FROM room_removed_members WHERE user_id = ?)
         ORDER BY created_at DESC LIMIT 20`
      )
      .all(userId) as unknown as RoomRow[];
    return rows.map(mapRoom);
  }

  closeRoom(roomId: string): void {
    this.db.prepare("UPDATE rooms SET status = 'closed' WHERE id = ?").run(roomId);
  }

  addMember(roomId: string, userId: string): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO room_members (room_id, user_id, joined_at)
         VALUES (?, ?, ?)
         ON CONFLICT(room_id, user_id) DO NOTHING`
      )
      .run(roomId, userId, now);
  }

  /** Removes the membership and keeps the user from joining this room again. */
  removeMember(roomId: string, userId: string): void {
    this.db
      .prepare("DELETE FROM room_members WHERE room_id = ? AND user_id = ?")
      .run(roomId, userId);
    this.db
      .prepare(
        `INSERT INTO room_removed_members (room_id, user_id, removed_at)
         VALUES (?, ?, ?)
         ON CONFLICT(room_id, user_id) DO NOTHING`
      )
      .run(roomId, userId, new Date().toISOString());
  }

  isRemoved(roomId: string, userId: string): boolean {
    return Boolean(
      this.db
        .prepare("SELECT 1 as ok FROM room_removed_members WHERE room_id = ? AND user_id = ?")
        .get(roomId, userId)
    );
  }

  isMember(roomId: string, userId: string): boolean {
    const row = this.db
      .prepare("SELECT 1 as ok FROM room_members WHERE room_id = ? AND user_id = ?")
      .get(roomId, userId) as { ok: number } | undefined;
    return Boolean(row);
  }

  listMembers(roomId: string): RoomMemberView[] {
    const rows = this.db
      .prepare(
        `SELECT rm.user_id, u.username, u.display_name, u.role, u.preferred_locale, rm.joined_at
         FROM room_members rm
         JOIN users u ON u.id = rm.user_id
         WHERE rm.room_id = ?
         ORDER BY rm.joined_at ASC`
      )
      .all(roomId) as unknown as MemberJoinedRow[];
    return rows.map((r) => ({
      userId: r.user_id,
      username: r.username,
      displayName: r.display_name,
      role: r.role,
      preferredLocale: r.preferred_locale,
      joinedAt: r.joined_at,
    }));
  }

  getCakeTime(roomId: string): string | null {
    const row = this.db.prepare("SELECT cake_time_utc FROM rooms WHERE id = ?").get(roomId) as
      | { cake_time_utc: string | null }
      | undefined;
    return row?.cake_time_utc ?? null;
  }

  setCakeTime(roomId: string, cakeTimeUtc: string | null): void {
    this.db.prepare("UPDATE rooms SET cake_time_utc = ? WHERE id = ?").run(cakeTimeUtc, roomId);
  }
}
