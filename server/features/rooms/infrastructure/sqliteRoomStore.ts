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

  listOpenRooms(): RoomEntity[] {
    const rows = this.db
      .prepare("SELECT * FROM rooms WHERE status = 'open' ORDER BY created_at DESC LIMIT 20")
      .all() as unknown as RoomRow[];
    return rows.map(mapRoom);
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
}
