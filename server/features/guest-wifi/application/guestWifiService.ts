import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { GuestWifi } from "../../../../src/domain/guestWifi.js";
import { appError, err, ok, type Result } from "../../../framework/result.js";
import { decodeBase64DataUrl, detectImageMagic } from "../../photo-wall/domain/photo.js";

const FILENAME_RE = /^[a-f0-9-]{36}\.(png|jpg|webp|gif)$/;
const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

/**
 * The guest Wi-Fi picture on the big screen. There is only ever one: a new picture replaces the
 * old one, which is deleted without a copy.
 */
export class GuestWifiService {
  private readonly dir: string;

  constructor(
    uploadDir: string,
    private readonly maxBytes: number
  ) {
    this.dir = path.resolve(uploadDir, "guest-wifi");
  }

  private files(): string[] {
    try {
      return fs.readdirSync(this.dir).filter((name) => FILENAME_RE.test(name));
    } catch {
      return [];
    }
  }

  /** The picture shown now; the newest one if an interrupted replace left two behind. */
  private currentFile(): string | null {
    const named = this.files().map((name) => ({
      name,
      mtime: fs.statSync(path.join(this.dir, name)).mtimeMs,
    }));
    named.sort((a, b) => b.mtime - a.mtime);
    return named[0]?.name ?? null;
  }

  current(): GuestWifi {
    const file = this.currentFile();
    return { imageUrl: file ? `/api/guest-wifi/${file}` : null };
  }

  replace(imageBase64: string): Result<GuestWifi> {
    const buf = decodeBase64DataUrl(imageBase64);
    if (!buf) {
      return err(appError("VALIDATION_ERROR", "photoWall.invalidImage", "Invalid image", 400));
    }
    if (buf.length > this.maxBytes) {
      return err(appError("VALIDATION_ERROR", "common.fileTooLarge", "Image too large", 413));
    }
    const detected = detectImageMagic(buf);
    if (!detected) {
      return err(
        appError(
          "VALIDATION_ERROR",
          "photoWall.unsupportedMedia",
          "Only PNG, JPEG, WebP or GIF images are allowed",
          400
        )
      );
    }
    const previous = this.files();
    fs.mkdirSync(this.dir, { recursive: true });
    const filename = `${randomUUID()}.${detected.ext}`;
    fs.writeFileSync(path.join(this.dir, filename), buf);
    // The old picture goes for good once the new one is on disk.
    for (const name of previous) {
      fs.rmSync(path.join(this.dir, name), { force: true });
    }
    return ok(this.current());
  }

  read(filename: string): Result<{ content: Buffer; mimeType: string }> {
    const ext = FILENAME_RE.exec(filename)?.[1];
    const absPath = path.join(this.dir, filename);
    if (!ext || !fs.existsSync(absPath)) {
      return err(appError("NOT_FOUND", "common.errorGeneric", "Picture not found", 404));
    }
    return ok({ content: fs.readFileSync(absPath), mimeType: MIME_BY_EXT[ext]! });
  }
}
