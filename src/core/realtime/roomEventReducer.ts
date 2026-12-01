import type {
  DanmuMessage,
  PolaroidPhotoItem,
  PolaroidReactionType,
} from "@domain/types";

export const DANMU_LIMIT = 60;

export function mergePhotoAdded(
  photos: PolaroidPhotoItem[],
  incoming: PolaroidPhotoItem
): PolaroidPhotoItem[] {
  const existingIdx = photos.findIndex((p) => p.id === incoming.id);
  if (existingIdx >= 0) {
    return photos.map((p) => (p.id === incoming.id ? incoming : p));
  }
  return [incoming, ...photos];
}

export function mergePhotoMoved(
  photos: PolaroidPhotoItem[],
  move: { photoId: string; x: number; y: number; zIndex: number }
): PolaroidPhotoItem[] {
  return photos.map((p) =>
    p.id === move.photoId ? { ...p, x: move.x, y: move.y, zIndex: move.zIndex } : p
  );
}

export function mergePhotoReacted(
  photos: PolaroidPhotoItem[],
  payload: { photoId: string; reactionUsers: Record<PolaroidReactionType, string[]> }
): PolaroidPhotoItem[] {
  return photos.map((p) =>
    p.id === payload.photoId ? { ...p, reactionUsers: payload.reactionUsers } : p
  );
}

export function mergePhotoTranslated(
  photos: PolaroidPhotoItem[],
  payload: { photoId: string; wishTranslations: PolaroidPhotoItem["wishTranslations"] }
): PolaroidPhotoItem[] {
  return photos.map((p) =>
    p.id === payload.photoId ? { ...p, wishTranslations: payload.wishTranslations } : p
  );
}

export function removePhoto(photos: PolaroidPhotoItem[], photoId: string): PolaroidPhotoItem[] {
  return photos.filter((p) => p.id !== photoId);
}

export function mergeDanmuAdded(
  list: DanmuMessage[],
  incoming: DanmuMessage
): DanmuMessage[] {
  if (list.some((d) => d.id === incoming.id)) {
    return list;
  }
  return [incoming, ...list].slice(0, DANMU_LIMIT);
}

export function removeDanmu(list: DanmuMessage[], danmuId: string): DanmuMessage[] {
  return list.filter((d) => d.id !== danmuId);
}
