import type { DatabaseSync } from "node:sqlite";
import type { GameKind, ServerGameState } from "../domain/gameEngine.js";

export interface StoredGameSession {
  roomId: string;
  activeGame: GameKind | null;
  state: ServerGameState | null;
  startedAt: string | null;
  updatedAt: string;
}

interface GameSessionRow {
  room_id: string;
  active_game: GameKind | null;
  state_json: string;
  updated_at: string;
}

export class SqliteGameStore {
  constructor(private readonly db: DatabaseSync) {}

  getSession(roomId: string): StoredGameSession | null {
    const row = this.db
      .prepare("SELECT room_id, active_game, state_json, updated_at FROM party_game_sessions WHERE room_id = ?")
      .get(roomId) as unknown as GameSessionRow | undefined;
    if (!row) {
      return null;
    }
    const parsed = JSON.parse(row.state_json) as {
      startedAt?: string | null;
      gameState?: ServerGameState | null;
    };
    return {
      roomId: row.room_id,
      activeGame: row.active_game,
      startedAt: parsed.startedAt ?? null,
      state: parsed.gameState ?? null,
      updatedAt: row.updated_at,
    };
  }

  saveSession(
    roomId: string,
    activeGame: GameKind | null,
    startedAt: string | null,
    gameState: ServerGameState | null
  ): StoredGameSession {
    const updatedAt = new Date().toISOString();
    const stateJson = JSON.stringify({ startedAt, gameState });
    this.db
      .prepare(
        `INSERT INTO party_game_sessions (room_id, active_game, state_json, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(room_id) DO UPDATE SET
           active_game = excluded.active_game,
           state_json = excluded.state_json,
           updated_at = excluded.updated_at`
      )
      .run(roomId, activeGame, stateJson, updatedAt);

    return {
      roomId,
      activeGame,
      startedAt,
      state: gameState,
      updatedAt,
    };
  }
}
