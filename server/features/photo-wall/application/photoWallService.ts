import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { AppConfig } from "../../../framework/config.js";
import { appError, err, ok, type Result } from "../../../framework/result.js";
import type { AuthUser, SupportedLocale } from "../../auth/domain/types.js";
import type { RealtimeHub } from "../../realtime/wsHub.js";
import type { SqliteRoomStore } from "../../rooms/infrastructure/sqliteRoomStore.js";
import {
  buildOfflineAlbumHtml,
  buildWishTranslations,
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

export class PhotoWallService {
  constructor(
    private readonly config: AppConfig,
    private readonly photoStore: SqlitePhotoStore,
    private readonly roomStore: SqliteRoomStore,
    private readonly realtimeHub: RealtimeHub
  ) {}

  private ensureRoomAccess(user: AuthUser, roomCode: string) {
    const room = this.roomStore.findByCode(roomCode);
    if (!room) {
      return err(appError("NOT_FOUND", "rooms.notFound", "Room not found", 404));
    }
    this.roomStore.addMember(room.id, user.id);
    return ok(room);
  }

  listPhotos(user: AuthUser, roomCode: string): Result<StoredPhotoView[]> {
    const roomRes = this.ensureRoomAccess(user, roomCode);
    if (!roomRes.ok) {
      return roomRes;
    }
    return ok(this.photoStore.listPhotosByRoom(roomRes.data.id));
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
    }
  ): Result<StoredPhotoView> {
    const roomRes = this.ensureRoomAccess(user, roomCode);
    if (!roomRes.ok) {
      return roomRes;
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

    const existingCount = this.photoStore.listPhotosByRoom(roomRes.data.id).length;
    const maxZ = this.photoStore.getMaxZIndex(roomRes.data.id);
    const col = existingCount % 3;
    const row = Math.floor(existingCount / 3);
    const safeCaption = input.captionText.trim() || "Party Snapshot";
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");

    const photo = this.photoStore.insertPhoto({
      roomId: roomRes.data.id,
      authorUserId: user.id,
      authorName: user.displayName,
      authorLocale: user.preferredLocale,
      filename,
      mimeType: detected.mime,
      naturalWidth: Math.max(100, Math.min(4000, Math.round(input.naturalWidth))),
      naturalHeight: Math.max(100, Math.min(4000, Math.round(input.naturalHeight))),
      caption: {
        en: safeCaption,
        "zh-CN": safeCaption,
        de: safeCaption,
        id: safeCaption,
      },
      wishOriginal: input.wishOriginal.trim() || "Happy Birthday!",
      wishTranslations: buildWishTranslations(input.wishOriginal, user.preferredLocale),
      x: 70 + col * 340,
      y: 70 + row * 400,
      zIndex: maxZ + 1,
      tiltDeg: ((existingCount % 3) - 1) * 2.1,
      takenAtLabel: `${hh}:${mm}`,
    });

    this.realtimeHub.broadcastPublic(roomRes.data.code, {
      type: "photo.added",
      payload: { photo },
    });
    return ok(photo);
  }

  movePhoto(
    user: AuthUser,
    roomCode: string,
    photoId: string,
    x: number,
    y: number,
    bringToFront = true
  ): Result<{ photoId: string; x: number; y: number; zIndex: number }> {
    const roomRes = this.ensureRoomAccess(user, roomCode);
    if (!roomRes.ok) {
      return roomRes;
    }
    const clampedX = Math.max(20, Math.min(2200, Math.round(x)));
    const clampedY = Math.max(20, Math.min(1500, Math.round(y)));
    const updated = this.photoStore.updatePhotoPosition(
      roomRes.data.id,
      photoId,
      clampedX,
      clampedY,
      bringToFront
    );
    if (!updated) {
      return err(appError("NOT_FOUND", "photoWall.notFound", "Photo not found", 404));
    }
    const payload = { photoId, ...updated };
    this.realtimeHub.broadcastPublic(roomRes.data.code, {
      type: "photo.moved",
      payload,
    });
    return ok(payload);
  }

  toggleReaction(
    user: AuthUser,
    roomCode: string,
    photoId: string,
    reaction: PolaroidReactionType
  ): Result<{ photoId: string; reactionUsers: Record<PolaroidReactionType, string[]> }> {
    const roomRes = this.ensureRoomAccess(user, roomCode);
    if (!roomRes.ok) {
      return roomRes;
    }
    const updated = this.photoStore.toggleReaction(roomRes.data.id, photoId, user.id, reaction);
    if (!updated) {
      return err(appError("NOT_FOUND", "photoWall.notFound", "Photo not found", 404));
    }
    const payload = { photoId, reactionUsers: updated };
    this.realtimeHub.broadcastPublic(roomRes.data.code, {
      type: "photo.reacted",
      payload,
    });
    return ok(payload);
  }

  exportRoomAlbumHtml(
    user: AuthUser,
    roomCode: string
  ): Result<{ filename: string; html: string }> {
    const roomRes = this.ensureRoomAccess(user, roomCode);
    if (!roomRes.ok) {
      return roomRes;
    }
    const photos = this.photoStore.listPhotosByRoom(roomRes.data.id);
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
        wishEn: p.wishTranslations.en,
        wishZh: p.wishTranslations["zh-CN"],
        wishDe: p.wishTranslations.de,
        wishId: p.wishTranslations.id,
        imageDataUrl,
      };
    });
    const html = buildOfflineAlbumHtml(roomRes.data.name, entries);
    return ok({
      filename: `owo-party-${roomRes.data.code.toLowerCase()}-album.html`,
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
    const roomRes = this.ensureRoomAccess(user, roomCode);
    if (!roomRes.ok) {
      return roomRes;
    }
    return ok(this.photoStore.listDanmuByRoom(roomRes.data.id));
  }

  postDanmu(
    user: AuthUser,
    roomCode: string,
    text: string,
    locale?: SupportedLocale
  ): Result<StoredDanmuMessage> {
    const roomRes = this.ensureRoomAccess(user, roomCode);
    if (!roomRes.ok) {
      return roomRes;
    }
    if (!text.trim()) {
      return err(appError("VALIDATION_ERROR", "tv.emptyDanmu", "Wish message cannot be empty", 400));
    }
    const msg = this.photoStore.insertDanmu(
      roomRes.data.id,
      user.displayName,
      locale ?? user.preferredLocale,
      text
    );
    this.realtimeHub.broadcastPublic(roomRes.data.code, {
      type: "danmu.added",
      payload: { danmu: msg },
    });
    return ok(msg);
  }
}
