/** Photos and live wishes of the current room, kept in step with the room socket. */
import { useCallback, useEffect, useState } from "react";
import type {
  DanmuMessage,
  PolaroidPhotoItem,
  PolaroidReactionType,
  SupportedLocale,
} from "@domain/types";
import {
  mergeDanmuAdded,
  mergePhotoAdded,
  mergePhotoMoved,
  mergePhotoReacted,
  mergePhotoTranslated,
  removeDanmu,
  removePhoto,
} from "@core/realtime/roomEventReducer";
import { apiFetch, apiSend, type ApiErrorBody } from "@app/apiClient";
import type { RoomBus } from "@app/useLiveRoom";
import { bringPolaroidToFront, movePolaroid } from "./domain/polaroidWallLogic";

export interface PhotoUpload {
  imageBase64: string;
  captionText: string;
  wishOriginal: string;
  naturalWidth: number;
  naturalHeight: number;
  participantUserIds?: string[];
}

/** Every action resolves to `null` on success, otherwise to the error to show. */
export type ActionOutcome = Promise<ApiErrorBody | null>;

export interface PhotoWall {
  photos: PolaroidPhotoItem[];
  danmu: DanmuMessage[];
  loading: boolean;
  error: ApiErrorBody | null;
  reload(): void;
  upload(input: PhotoUpload): ActionOutcome;
  remove(photoId: string): ActionOutcome;
  react(photoId: string, reaction: PolaroidReactionType): ActionOutcome;
  /** Local preview while dragging. */
  drag(photoId: string, x: number, y: number): void;
  /** Persist the final position after dragging. */
  drop(photoId: string, x: number, y: number): ActionOutcome;
  /** New layout of the whole wall; shared with everyone only if `persist` is set. */
  arrange(layout: PolaroidPhotoItem[], persist: boolean): ActionOutcome;
  sendDanmu(text: string, locale: SupportedLocale): ActionOutcome;
  removeDanmu(danmuId: string): ActionOutcome;
}

export function usePhotoWall(roomCode: string | null, bus: RoomBus): PhotoWall {
  const [photos, setPhotos] = useState<PolaroidPhotoItem[]>([]);
  const [danmu, setDanmu] = useState<DanmuMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const base = roomCode ? `/api/rooms/${encodeURIComponent(roomCode)}` : null;

  const load = useCallback(async () => {
    if (!base) return;
    const [photoRes, danmuRes] = await Promise.all([
      apiFetch<{ photos: PolaroidPhotoItem[] }>(`${base}/photos`),
      apiFetch<{ danmu: DanmuMessage[] }>(`${base}/danmu`),
    ]);
    if (photoRes.ok) setPhotos(photoRes.data.photos);
    if (danmuRes.ok) setDanmu(danmuRes.data.danmu);
    setError(!photoRes.ok ? photoRes.error : !danmuRes.ok ? danmuRes.error : null);
    setLoading(false);
  }, [base]);

  useEffect(() => {
    setPhotos([]);
    setDanmu([]);
    setError(null);
    setLoading(Boolean(base));
    void load();
  }, [base, load]);

  useEffect(
    () =>
      bus.subscribe(({ type, payload }) => {
        if (type === "room.snapshot") {
          // (Re)connected: anything may have been missed.
          void load();
        } else if (type === "photo.added") {
          setPhotos((prev) => mergePhotoAdded(prev, payload.photo as PolaroidPhotoItem));
        } else if (type === "photo.removed") {
          setPhotos((prev) => removePhoto(prev, payload.photoId as string));
        } else if (type === "photo.moved") {
          setPhotos((prev) =>
            mergePhotoMoved(prev, payload as Parameters<typeof mergePhotoMoved>[1])
          );
        } else if (type === "photo.reacted") {
          setPhotos((prev) =>
            mergePhotoReacted(prev, payload as Parameters<typeof mergePhotoReacted>[1])
          );
        } else if (type === "photo.translated") {
          setPhotos((prev) =>
            mergePhotoTranslated(prev, payload as Parameters<typeof mergePhotoTranslated>[1])
          );
        } else if (type === "danmu.added") {
          setDanmu((prev) => mergeDanmuAdded(prev, payload.danmu as DanmuMessage));
        } else if (type === "danmu.removed") {
          setDanmu((prev) => removeDanmu(prev, payload.danmuId as string));
        }
      }),
    [bus, load]
  );

  const noRoom: ApiErrorBody = {
    code: "CONFLICT",
    messageKey: "rooms.notMember",
    message: "No room joined",
  };

  return {
    photos,
    danmu,
    loading,
    error,
    reload() {
      setLoading(true);
      void load();
    },
    async upload(input) {
      if (!base) return noRoom;
      const res = await apiSend<{ photo: PolaroidPhotoItem }>(`${base}/photos`, "POST", input);
      if (!res.ok) return res.error;
      setPhotos((prev) => mergePhotoAdded(prev, res.data.photo));
      return null;
    },
    async remove(photoId) {
      if (!base) return noRoom;
      const res = await apiSend(`${base}/photos/${encodeURIComponent(photoId)}`, "DELETE");
      if (!res.ok) return res.error;
      setPhotos((prev) => removePhoto(prev, photoId));
      return null;
    },
    async react(photoId, reaction) {
      if (!base) return noRoom;
      const res = await apiSend<Parameters<typeof mergePhotoReacted>[1]>(
        `${base}/photos/${encodeURIComponent(photoId)}/reactions`,
        "POST",
        { reaction }
      );
      if (!res.ok) return res.error;
      setPhotos((prev) => mergePhotoReacted(prev, res.data));
      return null;
    },
    drag(photoId, x, y) {
      setPhotos((prev) => movePolaroid(bringPolaroidToFront(prev, photoId), photoId, x, y));
    },
    async drop(photoId, x, y) {
      if (!base) return noRoom;
      const res = await apiSend(
        `${base}/photos/${encodeURIComponent(photoId)}/position`,
        "PATCH",
        { x, y, bringToFront: true }
      );
      return res.ok ? null : res.error;
    },
    async arrange(layout, persist) {
      setPhotos(layout);
      if (!persist || !base) return null;
      const res = await apiSend(`${base}/photos/arrange`, "POST", {
        positions: layout.map((p) => ({ photoId: p.id, x: p.x, y: p.y })),
      });
      return res.ok ? null : res.error;
    },
    async sendDanmu(text, locale) {
      if (!base) return noRoom;
      const res = await apiSend<{ danmu: DanmuMessage }>(`${base}/danmu`, "POST", { text, locale });
      if (!res.ok) return res.error;
      setDanmu((prev) => mergeDanmuAdded(prev, res.data.danmu));
      return null;
    },
    async removeDanmu(danmuId) {
      if (!base) return noRoom;
      const res = await apiSend(`${base}/danmu/${encodeURIComponent(danmuId)}`, "DELETE");
      if (!res.ok) return res.error;
      setDanmu((prev) => removeDanmu(prev, danmuId));
      return null;
    },
  };
}
