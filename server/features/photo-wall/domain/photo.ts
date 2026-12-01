import type { SupportedLocale } from "../../auth/domain/types.js";

export type PolaroidReactionType = "cake" | "party" | "heart" | "fire";

export interface DetectedImageMagic {
  mime: "image/png" | "image/jpeg" | "image/webp" | "image/gif";
  ext: "png" | "jpg" | "webp" | "gif";
}

export interface AlbumPhotoEntry {
  caption: string;
  authorName: string;
  takenAtLabel: string;
  wishOriginal: string;
  wishTranslations: WishTranslations;
  imageDataUrl: string;
}

export function detectImageMagic(buf: Buffer): DetectedImageMagic | null {
  if (buf.length < 12) {
    return null;
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mime: "image/png", ext: "png" };
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  // GIF: GIF87a or GIF89a
  const gifHdr = buf.subarray(0, 6).toString("ascii");
  if (gifHdr === "GIF87a" || gifHdr === "GIF89a") {
    return { mime: "image/gif", ext: "gif" };
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
}

export function decodeBase64DataUrl(raw: string): Buffer | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const match = /^data:image\/[a-zA-Z0-9+.-]+;base64,([A-Za-z0-9+/=\s]+)$/.exec(trimmed);
  const b64 = match?.[1] ?? trimmed;
  try {
    const buf = Buffer.from(b64.replace(/\s+/g, ""), "base64");
    return buf.length > 0 ? buf : null;
  } catch {
    return null;
  }
}

/** Translations that actually exist; a missing locale means "not translated". */
export type WishTranslations = Partial<Record<SupportedLocale, string>>;

/**
 * Older releases stored the original text plus a fixed suffix as a "translation".
 * Returns the map without those entries.
 */
export function stripPlaceholderTranslations(
  original: string,
  translations: WishTranslations
): WishTranslations {
  const clean = original.trim();
  const placeholders: Record<SupportedLocale, string> = {
    en: `${clean} (EN)`,
    "zh-CN": `${clean}（生日快乐）`,
    de: `${clean} (Alles Gute!)`,
    id: `${clean} (Selamat Ulang Tahun!)`,
  };
  const kept: WishTranslations = {};
  for (const [locale, value] of Object.entries(translations) as Array<[SupportedLocale, string]>) {
    if (value !== placeholders[locale]) {
      kept[locale] = value;
    }
  }
  return kept;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildOfflineAlbumHtml(roomName: string, photos: AlbumPhotoEntry[]): string {
  const safeRoom = escapeHtml(roomName || "OwO Birthday Party");
  const cardsHtml = photos
    .map((p) => {
      const languages = (Object.entries(p.wishTranslations) as Array<[string, string]>)
        .filter(([, wish]) => wish !== p.wishOriginal)
        .map(([locale, wish]) => `<li><strong>${escapeHtml(locale)}:</strong> ${escapeHtml(wish)}</li>`)
        .join("");
      return `
      <article class="card">
        <div class="frame">
          <img src="${escapeHtml(p.imageDataUrl)}" alt="${escapeHtml(p.caption)}" />
        </div>
        <h2>${escapeHtml(p.caption)}</h2>
        <p class="meta">${escapeHtml(p.authorName)} · ${escapeHtml(p.takenAtLabel)}</p>
        <blockquote class="wish">${escapeHtml(p.wishOriginal)}</blockquote>
        ${languages ? `<ul class="langs">${languages}</ul>` : ""}
      </article>`;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeRoom} — Polaroid Memory Album</title>
  <style>
    body { margin: 0; padding: 32px 20px; font-family: system-ui, -apple-system, sans-serif; background: #0c0e14; color: #f1f5f9; }
    header { max-width: 1100px; margin: 0 auto 28px; border-bottom: 1px solid rgba(255,255,255,0.16); padding-bottom: 16px; }
    h1 { margin: 0 0 6px; font-size: 28px; color: #fbbf24; }
    .grid { max-width: 1100px; margin: 0 auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(290px, 1fr)); gap: 24px; }
    .card { background: #faf8f4; color: #1f1a1d; padding: 14px; border-radius: 6px; box-shadow: 0 18px 36px rgba(0,0,0,0.45); }
    .frame { background: #e2e8f0; border: 1px solid #d8cfc2; margin-bottom: 10px; text-align: center; }
    .frame img { width: 100%; max-height: 280px; object-fit: contain; display: block; }
    h2 { margin: 0 0 4px; font-size: 17px; }
    .meta { margin: 0 0 8px; font-size: 12px; color: #584e54; }
    .wish { margin: 0 0 8px; padding-left: 10px; border-left: 3px solid #be123c; font-weight: 600; }
    .langs { margin: 0; padding-left: 16px; font-size: 12px; color: #475569; }
  </style>
</head>
<body>
  <header>
    <h1>${safeRoom} · Polaroid Memory Album</h1>
    <p>${photos.length} Polaroids · Offline Archive generated by OwO-Birthday-Party</p>
  </header>
  <section class="grid">
    ${cardsHtml || "<p>No Polaroids captured yet.</p>"}
  </section>
</body>
</html>`;
}
