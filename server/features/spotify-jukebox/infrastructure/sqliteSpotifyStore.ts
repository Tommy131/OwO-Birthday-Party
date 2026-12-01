import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import {
  buildSpotifyCodeSvgUrl,
  type SpotifyMediaType,
  type SpotifyQueueRecord,
  type SpotifySessionKind,
  type SpotifySessionRecord,
} from "../domain/spotifyParser.js";

interface SpotifySessionRow {
  room_id: string;
  session_url: string;
  session_kind: SpotifySessionKind;
  spotify_uri: string | null;
  label: string;
  updated_by_name: string;
  updated_at: string;
}

interface SpotifyQueueRow {
  id: string;
  room_id: string;
  spotify_type: SpotifyMediaType;
  spotify_id: string;
  spotify_url: string;
  embed_url: string;
  title: string;
  artist: string;
  thumbnail_url: string | null;
  note: string;
  added_by_user_id: string;
  added_by_name: string;
  votes_json: string;
  created_at: string;
}

function toRecord(row: SpotifyQueueRow): SpotifyQueueRecord {
  let voterIds: string[] = [];
  try {
    const parsed = JSON.parse(row.votes_json);
    if (Array.isArray(parsed)) {
      voterIds = parsed.filter((v): v is string => typeof v === "string");
    }
  } catch {
    voterIds = [];
  }
  return {
    id: row.id,
    spotifyType: row.spotify_type,
    spotifyId: row.spotify_id,
    spotifyUrl: row.spotify_url,
    embedUrl: row.embed_url,
    title: row.title,
    artist: row.artist,
    thumbnailUrl: row.thumbnail_url,
    note: row.note,
    addedByUserId: row.added_by_user_id,
    addedByName: row.added_by_name,
    voterIds,
    createdAt: row.created_at,
  };
}

export class SqliteSpotifyStore {
  constructor(private readonly db: DatabaseSync) {}

  listByRoom(roomId: string): SpotifyQueueRecord[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM spotify_queue_items
         WHERE room_id = ?
         ORDER BY created_at DESC`
      )
      .all(roomId) as unknown as SpotifyQueueRow[];

    const mapped = rows.map(toRecord);
    mapped.sort((a, b) => {
      const voteDiff = b.voterIds.length - a.voterIds.length;
      if (voteDiff !== 0) return voteDiff;
      return b.createdAt.localeCompare(a.createdAt);
    });
    return mapped;
  }

  findById(itemId: string): (SpotifyQueueRecord & { roomId: string }) | null {
    const row = this.db
      .prepare("SELECT * FROM spotify_queue_items WHERE id = ?")
      .get(itemId) as SpotifyQueueRow | undefined;
    if (!row) return null;
    return { ...toRecord(row), roomId: row.room_id };
  }

  addItem(input: {
    roomId: string;
    spotifyType: SpotifyMediaType;
    spotifyId: string;
    spotifyUrl: string;
    embedUrl: string;
    title: string;
    artist: string;
    thumbnailUrl: string | null;
    note: string;
    addedByUserId: string;
    addedByName: string;
  }): SpotifyQueueRecord {
    const id = randomUUID();
    const createdAt = new Date().toISOString();
    const votes = [input.addedByUserId];
    this.db
      .prepare(
        `INSERT INTO spotify_queue_items
          (id, room_id, spotify_type, spotify_id, spotify_url, embed_url, title, artist, thumbnail_url, note, added_by_user_id, added_by_name, votes_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.roomId,
        input.spotifyType,
        input.spotifyId,
        input.spotifyUrl,
        input.embedUrl,
        input.title,
        input.artist,
        input.thumbnailUrl,
        input.note,
        input.addedByUserId,
        input.addedByName,
        JSON.stringify(votes),
        createdAt
      );
    return {
      id,
      spotifyType: input.spotifyType,
      spotifyId: input.spotifyId,
      spotifyUrl: input.spotifyUrl,
      embedUrl: input.embedUrl,
      title: input.title,
      artist: input.artist,
      thumbnailUrl: input.thumbnailUrl,
      note: input.note,
      addedByUserId: input.addedByUserId,
      addedByName: input.addedByName,
      voterIds: votes,
      createdAt,
    };
  }

  toggleVote(itemId: string, userId: string): SpotifyQueueRecord | null {
    const existing = this.findById(itemId);
    if (!existing) return null;
    const hasVoted = existing.voterIds.includes(userId);
    const nextVotes = hasVoted
      ? existing.voterIds.filter((id) => id !== userId)
      : [...existing.voterIds, userId];
    this.db
      .prepare("UPDATE spotify_queue_items SET votes_json = ? WHERE id = ?")
      .run(JSON.stringify(nextVotes), itemId);
    return {
      ...existing,
      voterIds: nextVotes,
    };
  }

  deleteItem(itemId: string): void {
    this.db.prepare("DELETE FROM spotify_queue_items WHERE id = ?").run(itemId);
  }

  getSession(roomId: string): SpotifySessionRecord | null {
    const row = this.db
      .prepare("SELECT * FROM spotify_room_sessions WHERE room_id = ?")
      .get(roomId) as SpotifySessionRow | undefined;
    if (!row) return null;
    return {
      sessionUrl: row.session_url,
      sessionKind: row.session_kind,
      spotifyUri: row.spotify_uri,
      spotifyCodeUrl: row.spotify_uri ? buildSpotifyCodeSvgUrl(row.spotify_uri) : null,
      label: row.label,
      updatedByName: row.updated_by_name,
      updatedAt: row.updated_at,
    };
  }

  upsertSession(
    roomId: string,
    input: {
      sessionUrl: string;
      sessionKind: SpotifySessionKind;
      spotifyUri: string | null;
      label: string;
      updatedByName: string;
    }
  ): SpotifySessionRecord {
    const updatedAt = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO spotify_room_sessions (room_id, session_url, session_kind, spotify_uri, label, updated_by_name, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(room_id) DO UPDATE SET
           session_url = excluded.session_url,
           session_kind = excluded.session_kind,
           spotify_uri = excluded.spotify_uri,
           label = excluded.label,
           updated_by_name = excluded.updated_by_name,
           updated_at = excluded.updated_at`
      )
      .run(
        roomId,
        input.sessionUrl,
        input.sessionKind,
        input.spotifyUri,
        input.label,
        input.updatedByName,
        updatedAt
      );
    return {
      sessionUrl: input.sessionUrl,
      sessionKind: input.sessionKind,
      spotifyUri: input.spotifyUri,
      spotifyCodeUrl: input.spotifyUri ? buildSpotifyCodeSvgUrl(input.spotifyUri) : null,
      label: input.label,
      updatedByName: input.updatedByName,
      updatedAt,
    };
  }

  clearSession(roomId: string): void {
    this.db.prepare("DELETE FROM spotify_room_sessions WHERE room_id = ?").run(roomId);
  }
}
