import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { AppConfig } from "../../../framework/config.js";
import type { Logger } from "../../../framework/logger.js";
import { RateLimiter } from "../../../framework/rateLimiter.js";
import { appError, err, ok, type Result } from "../../../framework/result.js";
import type { AiHostService } from "../../ai-host/application/aiHostService.js";
import type { AuthUser, SupportedLocale } from "../../auth/domain/types.js";
import type { RealtimeHub } from "../../realtime/wsHub.js";
import { resolveRoomAccess } from "../../rooms/application/roomAccess.js";
import type { SqliteRoomStore } from "../../rooms/infrastructure/sqliteRoomStore.js";
import {
  buildOfflineAlbumHtml,
  decodeBase64DataUrl,
  detectImageMagic,
  type PolaroidReactionType,
} from "../domain/photo.js";
import type {
  SqlitePhotoStore,
  StoredDanmuMessage,
  StoredPhotoView,
} from "../infrastructure/sqlitePhotoStore.js";

const SAFE_MEDIA_FILENAME_RE = /^[a-f0-9-]{8,64}\.(png|jpg|webp|gif)$/i;
const ALL_LOCALES: SupportedLocale[] = ["en", "zh-CN", "de", "id"];
const MINUTE_MS = 60_000;

/** Bounds of a card position on the virtual wall. */
export const WALL_MAX_X = 4000;
export const MAX_PHOTO_PARTICIPANTS = 50;
export const WALL_MAX_Y = 20_000;

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, Math.round(value)));

const rateLimited = () =>
  err(appError("RATE_LIMITED", "common.rateLimited", "Too many requests, slow down", 429));

const photoNotFound = () =>
  err(appError("NOT_FOUND", "photoWall.notFound", "Photo not found", 404));

export class PhotoWallService {
  private readonly uploadLimit = new RateLimiter(12, MINUTE_MS);
  private readonly danmuLimit = new RateLimiter(20, MINUTE_MS);
  private readonly pendingTranslations = new Set<Promise<void>>();
  /** Set by the composition root so game goals react to new or removed photos at once. */
  photosChanged: ((roomId: string, roomCode: string) => void) | null = null;

  constructor(
    private readonly config: AppConfig,
    private readonly photoStore: SqlitePhotoStore,
    private readonly roomStore: SqliteRoomStore,
    private readonly realtimeHub: RealtimeHub,
    private readonly aiHostService: AiHostService,
    private readonly logger: Logger
  ) {}

  private access(user: AuthUser, roomCode: string, mode: "read" | "write") {
    return resolveRoomAccess(this.roomStore, user, roomCode, mode);
  }

  listPhotos(user: AuthUser, roomCode: string): Result<StoredPhotoView[]> {
    const room = this.access(user, roomCode, "read");
    if (!room.ok) return room;
    return ok(this.photoStore.listPhotosByRoom(room.data.id));
  }

  uploadPhoto(
    user: AuthUser,
    roomCode: string,
    input: {
      imageBase64: string;
      captionText: string;
      wishOriginal: string;
      naturalWidth: number;
      naturalHeight: number;
      participantUserIds?: string[] | undefined;
    }
  ): Result<StoredPhotoView> {
    const room = this.access(user, roomCode, "write");
    if (!room.ok) return room;
    if (!this.uploadLimit.allow(user.id)) {
      return rateLimited();
    }
    // Tags only count for people who really are in this party; anything else is a bad request.
    const memberIds = new Set(this.roomStore.listMembers(room.data.id).map((m) => m.userId));
    const participants = [...new Set(input.participantUserIds ?? [])].filter(
      (id) => id !== user.id
    );
    if (participants.length > MAX_PHOTO_PARTICIPANTS || participants.some((id) => !memberIds.has(id))) {
      return err(
        appError(
          "VALIDATION_ERROR",
          "photoWall.invalidParticipants",
          "Tagged players must be members of this room",
          400
        )
      );
    }
    const buf = decodeBase64DataUrl(input.imageBase64);
    if (!buf) {
      return err(
        appError("VALIDATION_ERROR", "photoWall.invalidImage", "Invalid image payload", 400)
      );
    }
    const maxBytes = this.config.maxPhotoSizeMb * 1024 * 1024;
    if (buf.length > maxBytes) {
      return err(
        appError(
          "VALIDATION_ERROR",
          "photoWall.fileTooLarge",
          `Image exceeds ${this.config.maxPhotoSizeMb}MB limit`,
          413
        )
      );
    }
    const detected = detectImageMagic(buf);
    if (!detected) {
      return err(
        appError(
          "VALIDATION_ERROR",
          "photoWall.unsupportedMedia",
          "Only verified PNG, JPEG, WebP, or GIF binaries are allowed",
          400
        )
      );
    }

    const uploadDir = path.resolve(this.config.mediaUploadDir);
    fs.mkdirSync(uploadDir, { recursive: true });
    const filename = `${randomUUID()}.${detected.ext}`;
    fs.writeFileSync(path.join(uploadDir, filename), buf);

    const existingCount = this.photoStore.listPhotosByRoom(room.data.id).length;
    const maxZ = this.photoStore.getMaxZIndex(room.data.id);
    const col = existingCount % 3;
    const row = Math.floor(existingCount / 3);
    const safeCaption = input.captionText.trim() || "Party Snapshot";
    const wish = input.wishOriginal.trim() || "Happy Birthday!";
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");

    const photo = this.photoStore.insertPhoto({
      roomId: room.data.id,
      authorUserId: user.id,
      authorName: user.displayName,
      authorLocale: user.preferredLocale,
      filename,
      mimeType: detected.mime,
      naturalWidth: clamp(input.naturalWidth, 100, 4000),
      naturalHeight: clamp(input.naturalHeight, 100, 4000),
      caption: {
        en: safeCaption,
        "zh-CN": safeCaption,
        de: safeCaption,
        id: safeCaption,
      },
      wishOriginal: wish,
      wishTranslations: { [user.preferredLocale]: wish },
      participantUserIds: participants,
      x: 70 + col * 340,
      y: clamp(70 + row * 400, 20, WALL_MAX_Y),
      zIndex: maxZ + 1,
      tiltDeg: ((existingCount % 3) - 1) * 2.1,
      takenAtLabel: `${hh}:${mm}`,
    });

    this.realtimeHub.broadcastPublic(room.data.code, {
      type: "photo.added",
      payload: { photo },
    });
    this.translateInBackground(room.data.code, photo);
    this.photosChanged?.(room.data.id, room.data.code);
    return ok(photo);
  }

  /** The upload never waits for the translator. */
  private translateInBackground(roomCode: string, photo: StoredPhotoView): void {
    const targets = ALL_LOCALES.filter((l) => l !== photo.authorLocale);
    const task = this.aiHostService
      .translate(photo.wishOriginal, photo.authorLocale, targets)
      .then((translated) => {
        if (Object.keys(translated).length === 0) return;
        const wishTranslations = { ...photo.wishTranslations, ...translated };
        if (this.photoStore.updateTranslations(photo.id, wishTranslations)) {
          this.realtimeHub.broadcastPublic(roomCode, {
            type: "photo.translated",
            payload: { photoId: photo.id, wishTranslations },
          });
        }
      })
      .catch((error: unknown) => {
        this.logger.warn("Photo wish translation failed", {
          reason: error instanceof Error ? error.message : String(error),
        });
      })
      .finally(() => this.pendingTranslations.delete(task));
    this.pendingTranslations.add(task);
  }

  /** Lets shutdown (and tests) wait before the database closes. */
  async settleTranslations(): Promise<void> {
    await Promise.all(this.pendingTranslations);
  }

  deletePhoto(user: AuthUser, roomCode: string, photoId: string): Result<{ photoId: string }> {
    const room = this.access(user, roomCode, "write");
    if (!room.ok) return room;
    const photo = this.photoStore.findPhoto(room.data.id, photoId);
    if (!photo) return photoNotFound();
    if (user.role !== "host" && photo.authorUserId !== user.id) {
      return err(
        appError("FORBIDDEN", "photoWall.deleteForbidden", "Only the author or host", 403)
      );
    }
    this.photoStore.deletePhoto(photoId);
    if (SAFE_MEDIA_FILENAME_RE.test(photo.filename)) {
      fs.rmSync(path.resolve(this.config.mediaUploadDir, photo.filename), { force: true });
    }
    this.realtimeHub.broadcastPublic(room.data.code, {
      type: "photo.removed",
      payload: { photoId },
    });
    this.photosChanged?.(room.data.id, room.data.code);
    return ok({ photoId });
  }

  movePhoto(
    user: AuthUser,
    roomCode: string,
    photoId: string,
    x: number,
    y: number,
    bringToFront = true
  ): Result<{ photoId: string; x: number; y: number; zIndex: number }> {
    const room = this.access(user, roomCode, "write");
    if (!room.ok) return room;
    const updated = this.photoStore.updatePhotoPosition(
      room.data.id,
      photoId,
      clamp(x, 20, WALL_MAX_X),
      clamp(y, 20, WALL_MAX_Y),
      bringToFront
    );
    if (!updated) return photoNotFound();
    const payload = { photoId, ...updated };
    this.realtimeHub.broadcastPublic(room.data.code, {
      type: "photo.moved",
      payload,
    });
    return ok(payload);
  }

  /** Re-layout of the whole wall for everyone (scatter / tidy grid), host only. */
  arrangePhotos(
    user: AuthUser,
    roomCode: string,
    positions: Array<{ photoId: string; x: number; y: number }>
  ): Result<{ moved: number }> {
    const room = this.access(user, roomCode, "write");
    if (!room.ok) return room;
    if (user.role !== "host") {
      return err(appError("FORBIDDEN", "auth.hostRequired", "Host permission required", 403));
    }
    let moved = 0;
    for (const position of positions) {
      const updated = this.photoStore.updatePhotoPosition(
        room.data.id,
        position.photoId,
        clamp(position.x, 20, WALL_MAX_X),
        clamp(position.y, 20, WALL_MAX_Y),
        false
      );
      if (updated) {
        moved += 1;
        this.realtimeHub.broadcastPublic(room.data.code, {
          type: "photo.moved",
          payload: { photoId: position.photoId, ...updated },
        });
      }
    }
    return ok({ moved });
  }

  toggleReaction(
    user: AuthUser,
    roomCode: string,
    photoId: string,
    reaction: PolaroidReactionType
  ): Result<{ photoId: string; reactionUsers: Record<PolaroidReactionType, string[]> }> {
    const room = this.access(user, roomCode, "write");
    if (!room.ok) return room;
    const updated = this.photoStore.toggleReaction(room.data.id, photoId, user.id, reaction);
    if (!updated) return photoNotFound();
    const payload = { photoId, reactionUsers: updated };
    this.realtimeHub.broadcastPublic(room.data.code, {
      type: "photo.reacted",
      payload,
    });
    return ok(payload);
  }

  exportRoomAlbumHtml(
    user: AuthUser,
    roomCode: string
  ): Result<{ filename: string; html: string }> {
    const room = this.access(user, roomCode, "read");
    if (!room.ok) return room;
    const photos = this.photoStore.listPhotosByRoom(room.data.id);
    const uploadDir = path.resolve(this.config.mediaUploadDir);
    const entries = photos.map((p) => {
      const diskPath = path.resolve(uploadDir, p.filename);
      let imageDataUrl = p.imageUrl;
      if (diskPath.startsWith(uploadDir + path.sep) && fs.existsSync(diskPath)) {
        const b64 = fs.readFileSync(diskPath).toString("base64");
        imageDataUrl = `data:${p.mimeType};base64,${b64}`;
      }
      return {
        caption: p.caption.en,
        authorName: p.authorName,
        takenAtLabel: p.takenAtLabel,
        wishOriginal: p.wishOriginal,
        wishTranslations: p.wishTranslations,
        imageDataUrl,
      };
    });
    const html = buildOfflineAlbumHtml(room.data.name, entries);
    return ok({
      filename: `owo-party-${room.data.code.toLowerCase()}-album.html`,
      html,
    });
  }

  readMediaFile(filename: string): Result<{ content: Buffer; mimeType: string }> {
    if (!SAFE_MEDIA_FILENAME_RE.test(filename)) {
      return err(appError("BAD_REQUEST", "photoWall.invalidMedia", "Invalid media filename", 400));
    }
    const uploadDir = path.resolve(this.config.mediaUploadDir);
    const absPath = path.resolve(uploadDir, filename);
    if (!absPath.startsWith(uploadDir + path.sep) || !fs.existsSync(absPath)) {
      return err(appError("NOT_FOUND", "photoWall.notFound", "Media file not found", 404));
    }
    const ext = path.extname(filename).toLowerCase();
    const mimeType =
      ext === ".png"
        ? "image/png"
        : ext === ".jpg"
          ? "image/jpeg"
          : ext === ".webp"
            ? "image/webp"
            : "image/gif";
    return ok({
      content: fs.readFileSync(absPath),
      mimeType,
    });
  }

  listDanmu(user: AuthUser, roomCode: string): Result<StoredDanmuMessage[]> {
    const room = this.access(user, roomCode, "read");
    if (!room.ok) return room;
    return ok(this.photoStore.listDanmuByRoom(room.data.id));
  }

  postDanmu(
    user: AuthUser,
    roomCode: string,
    text: string,
    locale?: SupportedLocale
  ): Result<StoredDanmuMessage> {
    const room = this.access(user, roomCode, "write");
    if (!room.ok) return room;
    if (!text.trim()) {
      return err(appError("VALIDATION_ERROR", "tv.emptyDanmu", "Wish message cannot be empty", 400));
    }
    if (!this.danmuLimit.allow(user.id)) {
      return rateLimited();
    }
    const msg = this.photoStore.insertDanmu(
      room.data.id,
      user.displayName,
      locale ?? user.preferredLocale,
      text
    );
    this.realtimeHub.broadcastPublic(room.data.code, {
      type: "danmu.added",
      payload: { danmu: msg },
    });
    return ok(msg);
  }

  deleteDanmu(user: AuthUser, roomCode: string, danmuId: string): Result<{ danmuId: string }> {
    const room = this.access(user, roomCode, "write");
    if (!room.ok) return room;
    if (user.role !== "host") {
      return err(appError("FORBIDDEN", "auth.hostRequired", "Host permission required", 403));
    }
    if (!this.photoStore.deleteDanmu(room.data.id, danmuId)) {
      return err(appError("NOT_FOUND", "tv.danmuNotFound", "Message not found", 404));
    }
    this.realtimeHub.broadcastPublic(room.data.code, {
      type: "danmu.removed",
      payload: { danmuId },
    });
    return ok({ danmuId });
  }
}
