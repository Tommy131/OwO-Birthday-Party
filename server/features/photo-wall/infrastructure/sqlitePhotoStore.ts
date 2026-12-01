import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { SupportedLocale } from "../../auth/domain/types.js";
import type { PolaroidReactionType, WishTranslations } from "../domain/photo.js";

export interface StoredPhotoView {
  id: string;
  imageUrl: string;
  filename: string;
  mimeType: string;
  naturalWidth: number;
  naturalHeight: number;
  authorUserId: string;
  authorName: string;
  authorLocale: SupportedLocale;
  caption: Record<SupportedLocale, string>;
  wishOriginal: string;
  wishTranslations: WishTranslations;
  /** Room members the uploader tagged as being in the photo (the uploader is not listed). */
  participantUserIds: string[];
  takenAtLabel: string;
  x: number;
  y: number;
  zIndex: number;
  tiltDeg: number;
  reactionUsers: Record<PolaroidReactionType, string[]>;
}

export interface StoredDanmuMessage {
  id: string;
  author: string;
  locale: SupportedLocale;
  text: string;
}

interface PhotoRow {
  id: string;
  room_id: string;
  author_user_id: string;
  author_name: string;
  author_locale: SupportedLocale;
  filename: string;
  mime_type: string;
  natural_width: number;
  natural_height: number;
  caption_json: string;
  wish_original: string;
  wish_translations_json: string;
  participants_json: string;
  x: number;
  y: number;
  z_index: number;
  tilt_deg: number;
  taken_at_label: string;
  created_at: string;
}

interface ReactionRow {
  photo_id: string;
  user_id: string;
  reaction: PolaroidReactionType;
}

interface DanmuRow {
  id: string;
  author_name: string;
  locale: SupportedLocale;
  text: string;
}

function parseIds(json: string): string[] {
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export class SqlitePhotoStore {
  constructor(private readonly db: DatabaseSync) {}

  listPhotosByRoom(roomId: string): StoredPhotoView[] {
    const rows = this.db
      .prepare("SELECT * FROM photos WHERE room_id = ? ORDER BY created_at DESC, rowid DESC")
      .all(roomId) as unknown as PhotoRow[];

    if (rows.length === 0) {
      return [];
    }

    const reactionsByPhoto = new Map<string, Record<PolaroidReactionType, string[]>>();
    for (const r of rows) {
      reactionsByPhoto.set(r.id, { cake: [], party: [], heart: [], fire: [] });
    }

    const reactRows = this.db
      .prepare(
        `SELECT pr.photo_id, pr.user_id, pr.reaction
         FROM photo_reactions pr
         JOIN photos p ON p.id = pr.photo_id
         WHERE p.room_id = ?`
      )
      .all(roomId) as unknown as ReactionRow[];

    for (const rr of reactRows) {
      const bucket = reactionsByPhoto.get(rr.photo_id);
      if (bucket && bucket[rr.reaction]) {
        bucket[rr.reaction].push(rr.user_id);
      }
    }

    return rows.map((row) => ({
      id: row.id,
      imageUrl: `/api/media/${encodeURIComponent(row.filename)}`,
      filename: row.filename,
      mimeType: row.mime_type,
      naturalWidth: row.natural_width,
      naturalHeight: row.natural_height,
      authorUserId: row.author_user_id,
      authorName: row.author_name,
      authorLocale: row.author_locale,
      caption: JSON.parse(row.caption_json) as Record<SupportedLocale, string>,
      wishOriginal: row.wish_original,
      wishTranslations: JSON.parse(row.wish_translations_json) as WishTranslations,
      participantUserIds: parseIds(row.participants_json),
      takenAtLabel: row.taken_at_label,
      x: row.x,
      y: row.y,
      zIndex: row.z_index,
      tiltDeg: row.tilt_deg,
      reactionUsers: reactionsByPhoto.get(row.id) ?? { cake: [], party: [], heart: [], fire: [] },
    }));
  }

  insertPhoto(input: {
    id?: string | undefined;
    roomId: string;
    authorUserId: string;
    authorName: string;
    authorLocale: SupportedLocale;
    filename: string;
    mimeType: string;
    naturalWidth: number;
    naturalHeight: number;
    caption: Record<SupportedLocale, string>;
    wishOriginal: string;
    wishTranslations: WishTranslations;
    participantUserIds?: string[] | undefined;
    x: number;
    y: number;
    zIndex: number;
    tiltDeg: number;
    takenAtLabel: string;
  }): StoredPhotoView {
    const id = input.id ?? `photo-${randomUUID()}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO photos (
          id, room_id, author_user_id, author_name, author_locale, filename, mime_type,
          natural_width, natural_height, caption_json, wish_original, wish_translations_json,
          x, y, z_index, tilt_deg, taken_at_label, created_at, participants_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.roomId,
        input.authorUserId,
        input.authorName,
        input.authorLocale,
        input.filename,
        input.mimeType,
        input.naturalWidth,
        input.naturalHeight,
        JSON.stringify(input.caption),
        input.wishOriginal,
        JSON.stringify(input.wishTranslations),
        input.x,
        input.y,
        input.zIndex,
        input.tiltDeg,
        input.takenAtLabel,
        now,
        JSON.stringify(input.participantUserIds ?? [])
      );

    return {
      id,
      imageUrl: `/api/media/${encodeURIComponent(input.filename)}`,
      filename: input.filename,
      mimeType: input.mimeType,
      naturalWidth: input.naturalWidth,
      naturalHeight: input.naturalHeight,
      authorUserId: input.authorUserId,
      authorName: input.authorName,
      authorLocale: input.authorLocale,
      caption: input.caption,
      wishOriginal: input.wishOriginal,
      wishTranslations: input.wishTranslations,
      participantUserIds: input.participantUserIds ?? [],
      takenAtLabel: input.takenAtLabel,
      x: input.x,
      y: input.y,
      zIndex: input.zIndex,
      tiltDeg: input.tiltDeg,
      reactionUsers: { cake: [], party: [], heart: [], fire: [] },
    };
  }

  /** Light read for the icebreaker goals: who uploaded and who was tagged, nothing else. */
  listPhotoParticipants(roomId: string): Array<{ authorId: string; participantIds: string[] }> {
    const rows = this.db
      .prepare("SELECT author_user_id, participants_json FROM photos WHERE room_id = ?")
      .all(roomId) as unknown as Array<{ author_user_id: string; participants_json: string }>;
    return rows.map((row) => ({
      authorId: row.author_user_id,
      participantIds: parseIds(row.participants_json),
    }));
  }

  getMaxZIndex(roomId: string): number {
    const row = this.db
      .prepare("SELECT COALESCE(MAX(z_index), 0) AS max_z FROM photos WHERE room_id = ?")
      .get(roomId) as { max_z: number } | undefined;
    return row?.max_z ?? 0;
  }

  updatePhotoPosition(
    roomId: string,
    photoId: string,
    x: number,
    y: number,
    bringToFront: boolean
  ): { x: number; y: number; zIndex: number } | null {
    const existing = this.db
      .prepare("SELECT id, z_index FROM photos WHERE id = ? AND room_id = ?")
      .get(photoId, roomId) as { id: string; z_index: number } | undefined;
    if (!existing) {
      return null;
    }
    const nextZ = bringToFront ? this.getMaxZIndex(roomId) + 1 : existing.z_index;
    this.db
      .prepare("UPDATE photos SET x = ?, y = ?, z_index = ? WHERE id = ? AND room_id = ?")
      .run(x, y, nextZ, photoId, roomId);
    return { x, y, zIndex: nextZ };
  }

  toggleReaction(
    roomId: string,
    photoId: string,
    userId: string,
    reaction: PolaroidReactionType
  ): Record<PolaroidReactionType, string[]> | null {
    const existingPhoto = this.db
      .prepare("SELECT id FROM photos WHERE id = ? AND room_id = ?")
      .get(photoId, roomId) as { id: string } | undefined;
    if (!existingPhoto) {
      return null;
    }

    const existingReact = this.db
      .prepare("SELECT 1 FROM photo_reactions WHERE photo_id = ? AND user_id = ? AND reaction = ?")
      .get(photoId, userId, reaction);

    if (existingReact) {
      this.db
        .prepare("DELETE FROM photo_reactions WHERE photo_id = ? AND user_id = ? AND reaction = ?")
        .run(photoId, userId, reaction);
    } else {
      this.db
        .prepare(
          "INSERT INTO photo_reactions (photo_id, user_id, reaction, created_at) VALUES (?, ?, ?, ?)"
        )
        .run(photoId, userId, reaction, new Date().toISOString());
    }

    const reactRows = this.db
      .prepare("SELECT photo_id, user_id, reaction FROM photo_reactions WHERE photo_id = ?")
      .all(photoId) as unknown as ReactionRow[];
    const bucket: Record<PolaroidReactionType, string[]> = {
      cake: [],
      party: [],
      heart: [],
      fire: [],
    };
    for (const rr of reactRows) {
      if (bucket[rr.reaction]) {
        bucket[rr.reaction].push(rr.user_id);
      }
    }
    return bucket;
  }

  findPhoto(roomId: string, photoId: string): { authorUserId: string; filename: string } | null {
    const row = this.db
      .prepare("SELECT author_user_id, filename FROM photos WHERE id = ? AND room_id = ?")
      .get(photoId, roomId) as { author_user_id: string; filename: string } | undefined;
    return row ? { authorUserId: row.author_user_id, filename: row.filename } : null;
  }

  /** Reactions are removed by the foreign key cascade. */
  deletePhoto(photoId: string): void {
    this.db.prepare("DELETE FROM photos WHERE id = ?").run(photoId);
  }

  updateTranslations(photoId: string, translations: WishTranslations): boolean {
    const result = this.db
      .prepare("UPDATE photos SET wish_translations_json = ? WHERE id = ?")
      .run(JSON.stringify(translations), photoId);
    return Number(result.changes) > 0;
  }

  deleteDanmu(roomId: string, danmuId: string): boolean {
    const result = this.db
      .prepare("DELETE FROM danmu_messages WHERE id = ? AND room_id = ?")
      .run(danmuId, roomId);
    return Number(result.changes) > 0;
  }

  listDanmuByRoom(roomId: string): StoredDanmuMessage[] {
    const rows = this.db
      .prepare("SELECT id, author_name, locale, text FROM danmu_messages WHERE room_id = ? ORDER BY created_at DESC LIMIT 60")
      .all(roomId) as unknown as DanmuRow[];
    return rows.map((r) => ({
      id: r.id,
      author: r.author_name,
      locale: r.locale,
      text: r.text,
    }));
  }

  insertDanmu(
    roomId: string,
    authorName: string,
    locale: SupportedLocale,
    text: string
  ): StoredDanmuMessage {
    const id = `dm-${randomUUID()}`;
    const cleanText = text.trim().slice(0, 200);
    this.db
      .prepare(
        "INSERT INTO danmu_messages (id, room_id, author_name, locale, text, created_at) VALUES (?, ?, ?, ?, ?, ?)"
      )
      .run(id, roomId, authorName, locale, cleanText, new Date().toISOString());
    return {
      id,
      author: authorName,
      locale,
      text: cleanText,
    };
  }
}
