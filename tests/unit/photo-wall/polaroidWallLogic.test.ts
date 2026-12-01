import { describe, expect, it } from "vitest";
import type { PolaroidPhotoItem } from "@domain/types";
import {
  bringPolaroidToFront,
  computePolaroidFrameSize,
  hasUserReacted,
  togglePolaroidReaction,
} from "@modules/photo-wall/domain/polaroidWallLogic";

function makePhoto(id: string, naturalWidth: number, naturalHeight: number, zIndex = 1): PolaroidPhotoItem {
  return {
    id,
    imageUrl: `data:image/svg+xml,${id}`,
    naturalWidth,
    naturalHeight,
    authorUserId: "u-1",
    authorName: "Tommy",
    authorLocale: "zh-CN",
    caption: {
      en: "Memory",
      "zh-CN": "回忆",
      de: "Erinnerung",
      id: "Kenangan",
    },
    wishOriginal: "Happy Birthday!",
    wishTranslations: {
      en: "Happy Birthday!",
      "zh-CN": "生日快乐！",
      de: "Alles Gute!",
      id: "Selamat Ulang Tahun!",
    },
    takenAtLabel: "20:00",
    x: 80,
    y: 90,
    zIndex,
    tiltDeg: 0,
    reactionUsers: {
      heart: [],
      cake: [],
      fire: [],
      party: [],
    },
  };
}

describe("polaroidWallLogic", () => {
  it("computes uncropped classic 3D Polaroid dimensions across portrait, square, landscape, and wide ratios", () => {
    const portrait = computePolaroidFrameSize(420, 580);
    const square = computePolaroidFrameSize(500, 500);
    const landscape = computePolaroidFrameSize(600, 450);
    const wide = computePolaroidFrameSize(720, 380);

    expect(portrait.photoHeight).toBeGreaterThan(portrait.photoWidth);
    expect(square.photoHeight).toBe(square.photoWidth);
    expect(landscape.photoWidth).toBeGreaterThan(landscape.photoHeight);
    expect(wide.photoWidth / wide.photoHeight).toBeGreaterThan(landscape.photoWidth / landscape.photoHeight);

    for (const geom of [portrait, square, landscape, wide]) {
      expect(geom.cardWidth).toBe(geom.photoWidth + 28);
      expect(geom.cardHeight).toBe(geom.photoHeight + 124);
    }
  });

  it("toggles per-user reactions on second click while allowing distinct reaction types per user", () => {
    let photo = makePhoto("p1", 600, 450);

    photo = togglePolaroidReaction(photo, "heart", "guest-1");
    expect(hasUserReacted(photo, "heart", "guest-1")).toBe(true);
    expect(photo.reactionUsers.heart).toEqual(["guest-1"]);

    // Second reaction of a different kind by same user is allowed
    photo = togglePolaroidReaction(photo, "cake", "guest-1");
    expect(hasUserReacted(photo, "cake", "guest-1")).toBe(true);
    expect(photo.reactionUsers.cake).toEqual(["guest-1"]);

    // Clicking existing reaction again removes only that reaction
    photo = togglePolaroidReaction(photo, "heart", "guest-1");
    expect(hasUserReacted(photo, "heart", "guest-1")).toBe(false);
    expect(photo.reactionUsers.heart).toEqual([]);
    expect(hasUserReacted(photo, "cake", "guest-1")).toBe(true);

    // Separate user can still react with heart
    photo = togglePolaroidReaction(photo, "heart", "guest-2");
    expect(photo.reactionUsers.heart).toEqual(["guest-2"]);
  });

  it("brings dragged or selected Polaroid strictly above all sibling cards", () => {
    const wall = [
      makePhoto("p1", 500, 500, 2),
      makePhoto("p2", 600, 450, 7),
      makePhoto("p3", 420, 580, 4),
    ];

    const updated = bringPolaroidToFront(wall, "p1");
    const p1 = updated.find((p) => p.id === "p1");
    const p2 = updated.find((p) => p.id === "p2");
    expect(p1?.zIndex).toBe(8);
    expect(p2?.zIndex).toBe(7);
  });
});
