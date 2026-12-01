import { describe, expect, it } from "vitest";
import { dataUrlBytes, fitWithin, MAX_EDGE_PX } from "@modules/photo-wall/imagePreprocess";

describe("Photo preprocessing", () => {
  it("scales phone photos to the longest edge and leaves small pictures alone", () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: MAX_EDGE_PX, height: 1536 });
    expect(fitWithin(3024, 4032)).toEqual({ width: 1536, height: MAX_EDGE_PX });
    expect(fitWithin(640, 480)).toEqual({ width: 640, height: 480 });
    expect(fitWithin(10_000, 3)).toEqual({ width: MAX_EDGE_PX, height: 1 });
  });

  it("measures the decoded size of a data URL", () => {
    for (const size of [1, 2, 3, 100]) {
      const url = `data:image/jpeg;base64,${Buffer.alloc(size, 7).toString("base64")}`;
      expect(dataUrlBytes(url)).toBe(size);
    }
  });
});
