/** Synthesized clips on disk, named by the hash of what was said and by which voice. */
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const CLIP_ID = /^[a-f0-9]{64}$/;

export function clipId(voice: string, locale: string, text: string): string {
  return createHash("sha256").update(JSON.stringify([voice, locale, text])).digest("hex");
}

export class VoiceClipStore {
  constructor(private readonly dir: string) {}

  private file(id: string): string {
    return path.join(this.dir, `${id}.wav`);
  }

  /** Path of a cached clip, or `null`. Ids are checked so a request cannot leave the folder. */
  find(id: string): string | null {
    if (!CLIP_ID.test(id)) return null;
    const file = this.file(id);
    return fs.existsSync(file) ? file : null;
  }

  /** Writes through a temporary file, so a half-written clip is never served. */
  save(id: string, audio: Buffer): void {
    fs.mkdirSync(this.dir, { recursive: true });
    const partial = path.join(this.dir, `${id}.${randomUUID()}.part`);
    fs.writeFileSync(partial, audio);
    fs.renameSync(partial, this.file(id));
  }
}
