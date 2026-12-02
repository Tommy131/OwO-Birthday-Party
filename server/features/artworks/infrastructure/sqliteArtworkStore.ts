import type { DatabaseSync } from "node:sqlite";
import type { ArtworkItem, DrawingStroke } from "../../../../src/domain/drawing.js";
import type { GameKind } from "../../../../src/domain/gameViews.js";
import type { LocalizedTextMap } from "../../../../src/domain/types.js";

export interface StoredArtworkRecord {
  id: string;
  roomId: string;
  roomCode: string;
  gameId: string;
  gameKind: GameKind;
  roundNumber: number;
  stepIndex: number;
  artistUserId: string;
  artistName: string;
  prompt: LocalizedTextMap | null;
  guessText: string | null;
  guessedByName: string | null;
  solved: boolean;
  strokes: DrawingStroke[];
  width: number;
  height: number;
  fileRelPath: string;
  createdAt: string;
}

interface ArtworkRow {
  id: string;
  room_id: string;
  room_code: string;
  game_id: string;
  game_kind: string;
  round_number: number;
  step_index: number;
  artist_user_id: string;
  artist_name: string;
  prompt_json: string | null;
  guess_text: string | null;
  guessed_by_name: string | null;
  solved: number;
  strokes_json: string;
  width: number;
  height: number;
  file_rel_path: string;
  created_at: string;
}

function mapRow(row: ArtworkRow): StoredArtworkRecord {
  return {
    id: row.id,
    roomId: row.room_id,
    roomCode: row.room_code,
    gameId: row.game_id,
    gameKind: row.game_kind as GameKind,
    roundNumber: row.round_number,
    stepIndex: row.step_index,
    artistUserId: row.artist_user_id,
    artistName: row.artist_name,
    prompt: row.prompt_json ? (JSON.parse(row.prompt_json) as LocalizedTextMap) : null,
    guessText: row.guess_text,
    guessedByName: row.guessed_by_name,
    solved: row.solved === 1,
    strokes: JSON.parse(row.strokes_json) as DrawingStroke[],
    width: row.width,
    height: row.height,
    fileRelPath: row.file_rel_path,
    createdAt: row.created_at,
  };
}

export function toArtworkView(record: StoredArtworkRecord): ArtworkItem {
  return {
    id: record.id,
    roomId: record.roomId,
    roomCode: record.roomCode,
    gameId: record.gameId,
    gameKind: record.gameKind,
    roundNumber: record.roundNumber,
    stepIndex: record.stepIndex,
    artistUserId: record.artistUserId,
    artistName: record.artistName,
    prompt: record.prompt,
    guessText: record.guessText,
    guessedByName: record.guessedByName,
    solved: record.solved,
    strokes: record.strokes,
    width: record.width,
    height: record.height,
    imageUrl: `/api/rooms/${encodeURIComponent(record.roomCode)}/artworks/${encodeURIComponent(record.id)}/image.svg`,
    createdAt: record.createdAt,
  };
}

export class SqliteArtworkStore {
  constructor(private readonly db: DatabaseSync) {}

  /** Idempotent save keyed by (room_id, game_id, round_number, step_index). Returns true when inserted. */
  saveArtwork(record: StoredArtworkRecord): boolean {
    const res = this.db
      .prepare(
        `INSERT OR IGNORE INTO game_artworks (
          id, room_id, room_code, game_id, game_kind, round_number, step_index,
          artist_user_id, artist_name, prompt_json, guess_text, guessed_by_name,
          solved, strokes_json, width, height, file_rel_path, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        record.id,
        record.roomId,
        record.roomCode,
        record.gameId,
        record.gameKind,
        record.roundNumber,
        record.stepIndex,
        record.artistUserId,
        record.artistName,
        record.prompt ? JSON.stringify(record.prompt) : null,
        record.guessText,
        record.guessedByName,
        record.solved ? 1 : 0,
        JSON.stringify(record.strokes),
        record.width,
        record.height,
        record.fileRelPath,
        record.createdAt
      );
    return res.changes > 0;
  }

  listByRoom(roomId: string): StoredArtworkRecord[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM game_artworks
         WHERE room_id = ?
         ORDER BY created_at DESC, round_number ASC, step_index ASC`
      )
      .all(roomId) as unknown as ArtworkRow[];
    return rows.map(mapRow);
  }

  getById(roomId: string, artworkId: string): StoredArtworkRecord | null {
    const row = this.db
      .prepare("SELECT * FROM game_artworks WHERE room_id = ? AND id = ?")
      .get(roomId, artworkId) as unknown as ArtworkRow | undefined;
    return row ? mapRow(row) : null;
  }
}
