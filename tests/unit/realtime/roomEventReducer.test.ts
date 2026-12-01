import { describe, expect, it } from "vitest";
import type { DanmuMessage, PolaroidPhotoItem } from "@domain/types";
import {
  mergeDanmuAdded,
  mergePhotoAdded,
  mergePhotoMoved,
  mergePhotoReacted,
} from "@core/realtime/roomEventReducer";

function makePhoto(id: string): PolaroidPhotoItem {
  return {
    id,
    imageUrl: `/api/media/${id}.png`,
    naturalWidth: 600,
    naturalHeight: 450,
    authorUserId: "u-1",
    authorName: "Tommy",
    authorLocale: "zh-CN",
    caption: { en: "Snap", "zh-CN": "合影", de: "Foto", id: "Foto" },
    wishOriginal: "Cheers!",
    wishTranslations: { en: "Cheers!", "zh-CN": "干杯！", de: "Prost!", id: "Bersulang!" },
    takenAtLabel: "21:00",
    x: 40,
    y: 50,
    zIndex: 1,
    tiltDeg: 0,
    reactionUsers: { cake: [], party: [], heart: [], fire: [] },
  };
}

describe("Room Realtime WS State Reducers", () => {
  it("merges incoming photos without duplicates and updates positions/reactions in place", () => {
    const p1 = makePhoto("p1");
    const p2 = makePhoto("p2");

    let wall = mergePhotoAdded([p1], p2);
    expect(wall.map((p) => p.id)).toEqual(["p2", "p1"]);

    // Deduplicate existing id cleanly
    wall = mergePhotoAdded(wall, { ...p2, x: 99 });
    expect(wall).toHaveLength(2);
    expect(wall.find((p) => p.id === "p2")?.x).toBe(99);

    wall = mergePhotoMoved(wall, { photoId: "p1", x: 320, y: 180, zIndex: 9 });
    expect(wall.find((p) => p.id === "p1")).toMatchObject({ x: 320, y: 180, zIndex: 9 });

    wall = mergePhotoReacted(wall, {
      photoId: "p1",
      reactionUsers: { cake: ["u-1"], party: [], heart: ["u-2"], fire: [] },
    });
    expect(wall.find((p) => p.id === "p1")?.reactionUsers.cake).toEqual(["u-1"]);
  });

  it("merges danmu messages chronologically without duplicates", () => {
    const d1: DanmuMessage = { id: "d1", author: "Lukas", locale: "de", text: "Alles Gute!" };
    const d2: DanmuMessage = { id: "d2", author: "Budi", locale: "id", text: "Selamat!" };

    let list = mergeDanmuAdded([d1], d2);
    expect(list.map((d) => d.id)).toEqual(["d2", "d1"]);

    list = mergeDanmuAdded(list, d2);
    expect(list).toHaveLength(2);
  });
});
