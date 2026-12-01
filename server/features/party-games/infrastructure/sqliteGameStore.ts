import type { DatabaseSync } from "node:sqlite";
import { SESSION_VERSION, type GameSession } from "../domain/session.js";

interface Row {
  room_id: string;
  state_json: string;
}

/**
 * One match per room. Uses its own table so an older release (which reads the legacy
 * `party_game_sessions` table) keeps working after a rollback.
 */
export class SqliteGameStore {
  constructor(private readonly db: DatabaseSync) {}

  getSession(roomId: string): GameSession | null {
    const row = this.db
      .prepare("SELECT room_id, state_json FROM game_sessions WHERE room_id = ?")
      .get(roomId) as unknown as Row | undefined;
    return row ? parseSession(row.state_json) : null;
  }

  saveSession(roomId: string, session: GameSession): void {
    this.db
      .prepare(
        `INSERT INTO game_sessions (room_id, state_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(room_id) DO UPDATE SET
           state_json = excluded.state_json,
           updated_at = excluded.updated_at`
      )
      .run(roomId, JSON.stringify(session), new Date().toISOString());
  }

  deleteSession(roomId: string): void {
    this.db.prepare("DELETE FROM game_sessions WHERE room_id = ?").run(roomId);
  }

  /** Running matches of open rooms, for the timer sweep. */
  listActive(): Array<{ roomId: string; roomCode: string; session: GameSession }> {
    const rows = this.db
      .prepare(
        `SELECT g.room_id, g.state_json, r.code
         FROM game_sessions g JOIN rooms r ON r.id = g.room_id
         WHERE r.status = 'open'`
      )
      .all() as unknown as Array<Row & { code: string }>;
    return rows.flatMap((row) => {
      const session = parseSession(row.state_json);
      return session?.stage === "playing"
        ? [{ roomId: row.room_id, roomCode: row.code, session }]
        : [];
    });
  }
}

/** Sessions written in another format are treated as "no game". */
function parseSession(json: string): GameSession | null {
  const parsed = JSON.parse(json) as Partial<GameSession>;
  return parsed.version === SESSION_VERSION ? (parsed as GameSession) : null;
}
