import type { PolaroidPhotoItem, PolaroidReactionType } from "@domain/types";

export interface PolaroidFrameGeometry {
  photoWidth: number;
  photoHeight: number;
  cardWidth: number;
  cardHeight: number;
}

const FRAME_PADDING_SIDE = 14;
const FRAME_PADDING_TOP = 14;
const FRAME_CHIN_HEIGHT = 110;
const MIN_PHOTO_DIM = 145;
const MAX_PHOTO_WIDTH = 310;
const MAX_PHOTO_HEIGHT = 310;

export function computePolaroidFrameSize(
  naturalWidth: number,
  naturalHeight: number
): PolaroidFrameGeometry {
  const safeW = naturalWidth > 0 ? naturalWidth : 600;
  const safeH = naturalHeight > 0 ? naturalHeight : 450;
  const ratio = safeW / safeH;

  let photoWidth = 240;
  let photoHeight = photoWidth / ratio;

  if (photoHeight > MAX_PHOTO_HEIGHT) {
    photoHeight = MAX_PHOTO_HEIGHT;
    photoWidth = photoHeight * ratio;
  }
  if (photoWidth > MAX_PHOTO_WIDTH) {
    photoWidth = MAX_PHOTO_WIDTH;
    photoHeight = photoWidth / ratio;
  }

  photoWidth = Math.max(MIN_PHOTO_DIM, Math.round(photoWidth));
  photoHeight = Math.max(MIN_PHOTO_DIM, Math.round(photoHeight));

  return {
    photoWidth,
    photoHeight,
    cardWidth: photoWidth + FRAME_PADDING_SIDE * 2,
    cardHeight: photoHeight + FRAME_PADDING_TOP + FRAME_CHIN_HEIGHT,
  };
}

export function togglePolaroidReaction(
  photo: PolaroidPhotoItem,
  reaction: PolaroidReactionType,
  userId: string
): PolaroidPhotoItem {
  const existing = photo.reactionUsers[reaction] ?? [];
  const hasReacted = existing.includes(userId);
  const nextUsers = hasReacted
    ? existing.filter((id) => id !== userId)
    : [...existing, userId];

  return {
    ...photo,
    reactionUsers: {
      ...photo.reactionUsers,
      [reaction]: nextUsers,
    },
  };
}

export function hasUserReacted(
  photo: PolaroidPhotoItem,
  reaction: PolaroidReactionType,
  userId: string
): boolean {
  return (photo.reactionUsers[reaction] ?? []).includes(userId);
}

export function bringPolaroidToFront(
  photos: PolaroidPhotoItem[],
  photoId: string
): PolaroidPhotoItem[] {
  const maxZ = photos.reduce((max, p) => Math.max(max, p.zIndex), 1);
  return photos.map((p) => (p.id === photoId ? { ...p, zIndex: maxZ + 1 } : p));
}

/** Size of the virtual wall; the server clamps to the same bounds. */
export const WALL_WIDTH = 4000;
export const WALL_HEIGHT = 20_000;

export function movePolaroid(
  photos: PolaroidPhotoItem[],
  photoId: string,
  x: number,
  y: number,
  canvasWidth = WALL_WIDTH,
  canvasHeight = WALL_HEIGHT
): PolaroidPhotoItem[] {
  return photos.map((p) => {
    if (p.id !== photoId) {
      return p;
    }
    const geom = computePolaroidFrameSize(p.naturalWidth, p.naturalHeight);
    const clampedX = Math.max(20, Math.min(canvasWidth - geom.cardWidth - 20, Math.round(x)));
    const clampedY = Math.max(20, Math.min(canvasHeight - geom.cardHeight - 20, Math.round(y)));
    return { ...p, x: clampedX, y: clampedY };
  });
}

export function arrangeGridPolaroids(
  photos: PolaroidPhotoItem[],
  columns = 3
): PolaroidPhotoItem[] {
  const startX = 70;
  const startY = 80;
  const colGap = 355;
  const rowGap = 430;
  return photos.map((p, idx) => {
    const col = idx % columns;
    const row = Math.floor(idx / columns);
    return {
      ...p,
      x: startX + col * colGap,
      y: startY + row * rowGap,
      tiltDeg: ((idx % 3) - 1) * 1.2,
    };
  });
}

export function scatterPolaroids(
  photos: PolaroidPhotoItem[],
  seed = Date.now()
): PolaroidPhotoItem[] {
  let state = seed % 2147483647;
  if (state <= 0) {
    state += 2147483646;
  }
  const nextRand = () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };

  return photos.map((p, idx) => {
    const baseCol = idx % 3;
    const baseRow = Math.floor(idx / 3);
    const x = Math.round(60 + baseCol * 360 + (nextRand() - 0.5) * 110);
    const y = Math.round(60 + baseRow * 410 + (nextRand() - 0.5) * 90);
    const tiltDeg = Number(((nextRand() - 0.5) * 10).toFixed(1));
    return {
      ...p,
      x: Math.max(30, x),
      y: Math.max(30, y),
      tiltDeg,
    };
  });
}
