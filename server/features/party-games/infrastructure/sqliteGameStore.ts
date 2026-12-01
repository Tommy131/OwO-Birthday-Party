import type { DatabaseSync } from "node:sqlite";
import type { GameSlot } from "../../../../src/domain/gameViews.js";
import { SESSION_VERSION, type GameSession } from "../domain/session.js";

interface Row {
  room_id: string;
  state_json: string;
}

const TABLES: Record<GameSlot, string> = {
  main: "game_sessions",
  side: "side_game_sessions",
};

const SLOTS = Object.keys(TABLES) as GameSlot[];

/**
 * One match per room and slot. Uses its own tables so an older release (which reads the legacy
 * `party_game_sessions` table) keeps working after a rollback.
 */
export class SqliteGameStore {
  constructor(private readonly db: DatabaseSync) {}

  getSession(roomId: string, slot: GameSlot = "main"): GameSession | null {
    const row = this.db
      .prepare(`SELECT room_id, state_json FROM ${TABLES[slot]} WHERE room_id = ?`)
      .get(roomId) as unknown as Row | undefined;
    return row ? parseSession(row.state_json) : null;
  }

  saveSession(roomId: string, session: GameSession, slot: GameSlot = "main"): void {
    this.db
      .prepare(
        `INSERT INTO ${TABLES[slot]} (room_id, state_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(room_id) DO UPDATE SET
           state_json = excluded.state_json,
           updated_at = excluded.updated_at`
      )
      .run(roomId, JSON.stringify(session), new Date().toISOString());
  }

  deleteSession(roomId: string, slot: GameSlot = "main"): void {
    this.db.prepare(`DELETE FROM ${TABLES[slot]} WHERE room_id = ?`).run(roomId);
  }

  deleteRoom(roomId: string): void {
    for (const slot of SLOTS) this.deleteSession(roomId, slot);
  }

  /** Running matches of open rooms, for the timer sweep. */
  listActive(): Array<{ roomId: string; roomCode: string; slot: GameSlot; session: GameSession }> {
    return SLOTS.flatMap((slot) => {
      const rows = this.db
        .prepare(
          `SELECT g.room_id, g.state_json, r.code
           FROM ${TABLES[slot]} g JOIN rooms r ON r.id = g.room_id
           WHERE r.status = 'open'`
        )
        .all() as unknown as Array<Row & { code: string }>;
      return rows.flatMap((row) => {
        const session = parseSession(row.state_json);
        return session?.stage === "playing"
          ? [{ roomId: row.room_id, roomCode: row.code, slot, session }]
          : [];
      });
    });
  }
}

/** Sessions written in another format are treated as "no game". */
function parseSession(json: string): GameSession | null {
  const parsed = JSON.parse(json) as Partial<GameSession>;
  return parsed.version === SESSION_VERSION ? (parsed as GameSession) : null;
}
