import type { DatabaseSync } from "node:sqlite";
import { initialPlayerState, type PlayerState, type PlayerTrack } from "../domain/playerState.js";

interface TrackRow {
  id: string;
  source: "upload" | "url";
  title: string;
  artist: string;
  url: string;
  filename: string | null;
  mime_type: string | null;
  added_by_user_id: string;
  added_by_name: string;
}

export interface StoredTrack extends PlayerTrack {
  filename: string | null;
  mimeType: string | null;
}

function toTrack(row: TrackRow): StoredTrack {
  return {
    id: row.id,
    source: row.source,
    title: row.title,
    artist: row.artist,
    url: row.url,
    addedByUserId: row.added_by_user_id,
    addedByName: row.added_by_name,
    filename: row.filename,
    mimeType: row.mime_type,
  };
}

export class SqlitePlayerStore {
  constructor(private readonly db: DatabaseSync) {}

  loadState(nowMs: number): PlayerState {
    const row = this.db.prepare("SELECT state_json FROM player_state WHERE id = 1").get() as
      | { state_json: string }
      | undefined;
    const fallback = initialPlayerState(nowMs);
    return row ? { ...fallback, ...(JSON.parse(row.state_json) as PlayerState) } : fallback;
  }

  saveState(state: PlayerState): void {
    this.db
      .prepare(
        `INSERT INTO player_state (id, state_json, updated_at) VALUES (1, ?, ?)
         ON CONFLICT(id) DO UPDATE SET state_json = excluded.state_json, updated_at = excluded.updated_at`
      )
      .run(JSON.stringify(state), new Date().toISOString());
  }

  listTracks(): StoredTrack[] {
    const rows = this.db
      .prepare("SELECT * FROM player_tracks ORDER BY created_at, rowid")
      .all() as unknown as TrackRow[];
    return rows.map(toTrack);
  }

  findByFilename(filename: string): StoredTrack | null {
    const row = this.db.prepare("SELECT * FROM player_tracks WHERE filename = ?").get(filename) as
      | TrackRow
      | undefined;
    return row ? toTrack(row) : null;
  }

  addTrack(track: StoredTrack, sizeBytes: number): void {
    this.db
      .prepare(
        `INSERT INTO player_tracks
           (id, source, title, artist, url, filename, mime_type, size_bytes, added_by_user_id, added_by_name, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        track.id,
        track.source,
        track.title,
        track.artist,
        track.url,
        track.filename,
        track.mimeType,
        sizeBytes,
        track.addedByUserId,
        track.addedByName,
        new Date().toISOString()
      );
  }

  deleteTrack(id: string): void {
    this.db.prepare("DELETE FROM player_tracks WHERE id = ?").run(id);
  }
}
