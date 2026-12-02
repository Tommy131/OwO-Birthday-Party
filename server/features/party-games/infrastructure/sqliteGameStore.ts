import type { DatabaseSync } from "node:sqlite";
import type { GameKind } from "../../../../src/domain/gameViews.js";
import { SESSION_VERSION, upgradeSession, type GameSession } from "../domain/session.js";

interface Row {
  room_id: string;
  state_json: string;
}

/**
 * Multi-game store per room: a room may run several concurrent matches (plus missions), so
 * unseated players can start or join other games instead of being forced to watch one table.
 */
export class SqliteGameStore {
  constructor(private readonly db: DatabaseSync) {}

  listSessions(roomId: string): GameSession[] {
    const rows = this.db
      .prepare(
        `SELECT state_json FROM room_game_sessions
         WHERE room_id = ?
         ORDER BY updated_at DESC`
      )
      .all(roomId) as unknown as Array<{ state_json: string }>;
    return rows.flatMap((row) => {
      const session = parseSession(row.state_json);
      return session ? [session] : [];
    });
  }

  getSessionById(roomId: string, gameId: string): GameSession | null {
    const row = this.db
      .prepare("SELECT state_json FROM room_game_sessions WHERE room_id = ? AND game_id = ?")
      .get(roomId, gameId) as unknown as { state_json: string } | undefined;
    return row ? parseSession(row.state_json) : null;
  }

  saveSession(roomId: string, session: GameSession): void {
    this.db
      .prepare(
        `INSERT INTO room_game_sessions (game_id, room_id, kind, stage, state_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(game_id) DO UPDATE SET
           kind = excluded.kind,
           stage = excluded.stage,
           state_json = excluded.state_json,
           updated_at = excluded.updated_at`
      )
      .run(
        session.gameId,
        roomId,
        session.kind,
        session.stage,
        JSON.stringify(session),
        new Date().toISOString()
      );
  }

  deleteSession(roomId: string, gameId: string): void {
    this.db
      .prepare("DELETE FROM room_game_sessions WHERE room_id = ? AND game_id = ?")
      .run(roomId, gameId);
  }

  deleteRoom(roomId: string): void {
    this.db.prepare("DELETE FROM room_game_sessions WHERE room_id = ?").run(roomId);
    this.db.prepare("DELETE FROM game_sessions WHERE room_id = ?").run(roomId);
    this.db.prepare("DELETE FROM side_game_sessions WHERE room_id = ?").run(roomId);
  }

  /** Running matches of open rooms, for the timer sweep. */
  listActive(): Array<{ roomId: string; roomCode: string; session: GameSession }> {
    const rows = this.db
      .prepare(
        `SELECT g.room_id, g.state_json, r.code
         FROM room_game_sessions g JOIN rooms r ON r.id = g.room_id
         WHERE r.status = 'open' AND g.stage = 'playing'`
      )
      .all() as unknown as Array<Row & { code: string }>;
    return rows.flatMap((row) => {
      const session = parseSession(row.state_json);
      return session?.stage === "playing"
        ? [{ roomId: row.room_id, roomCode: row.code, session }]
        : [];
    });
  }

  /** Maps each actively playing seated member in a room to their current game kind. */
  listMemberActiveGames(roomId: string): Record<string, GameKind> {
    const map: Record<string, GameKind> = {};
    const sessions = this.listSessions(roomId).filter((s) => s.stage === "playing");
    // Board games take display priority over side missions if a player is in both.
    for (const s of sessions) {
      if (s.kind === "missions") {
        for (const seat of s.seats) {
          map[seat.userId] = s.kind;
        }
      }
    }
    for (const s of sessions) {
      if (s.kind !== "missions") {
        for (const seat of s.seats) {
          map[seat.userId] = s.kind;
        }
      }
    }
    return map;
  }
}

/** Sessions written in another format are treated as "no game". */
function parseSession(json: string): GameSession | null {
  try {
    const parsed = JSON.parse(json) as Partial<GameSession>;
    return parsed.version === SESSION_VERSION ? upgradeSession(parsed as GameSession) : null;
  } catch {
    return null;
  }
}
