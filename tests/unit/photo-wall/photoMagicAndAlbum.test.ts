import { describe, expect, it } from "vitest";
import {
  buildOfflineAlbumHtml,
  decodeBase64DataUrl,
  detectImageMagic,
} from "../../../server/features/photo-wall/domain/photo.js";

describe("M2 Photo Magic Bytes & Offline Memory Album", () => {
  it("detects PNG, JPEG, WebP, and GIF signatures and rejects spoofed or script binaries", () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    expect(detectImageMagic(png)).toEqual({ mime: "image/png", ext: "png" });

    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
    expect(detectImageMagic(jpg)).toEqual({ mime: "image/jpeg", ext: "jpg" });

    const webp = Buffer.from("RIFF1234WEBPVP8 ", "ascii");
    expect(detectImageMagic(webp)).toEqual({ mime: "image/webp", ext: "webp" });

    const gif = Buffer.from("GIF89a0123456", "ascii");
    expect(detectImageMagic(gif)).toEqual({ mime: "image/gif", ext: "gif" });

    const fakeSvg = Buffer.from('<svg onload="alert(1)"></svg>', "utf8");
    expect(detectImageMagic(fakeSvg)).toBeNull();
  });

  it("decodes valid image base64 data URLs", () => {
    const raw = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
    const decoded = decodeBase64DataUrl(`data:image/png;base64,${raw.toString("base64")}`);
    expect(decoded?.equals(raw)).toBe(true);
    expect(decodeBase64DataUrl("")).toBeNull();
  });

  it("escapes HTML/script content safely inside exported offline memory albums", () => {
    const html = buildOfflineAlbumHtml("Tommy <25>", [
      {
        caption: 'Cake <script>alert(1)</script>',
        authorName: 'Alice "Host"',
        takenAtLabel: "21:00",
        wishOriginal: "<img onerror=alert(2)>",
        wishEn: "Happy Birthday!",
        wishZh: "生日快乐！",
        wishDe: "Alles Gute!",
        wishId: "Selamat!",
        imageDataUrl: "data:image/png;base64,AAAA",
      },
    ]);
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).not.toContain("<img onerror");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).toContain("Happy Birthday!");
  });
});
