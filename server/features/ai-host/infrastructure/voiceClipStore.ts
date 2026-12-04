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

  /**
   * Changes whenever everything is cleared. It is part of every clip's name, so phones and the
   * television, which keep clips for a long time, cannot replay the ones that were thrown away.
   */
  epoch(): string {
    try {
      return fs.readFileSync(path.join(this.dir, "epoch"), "utf8").trim();
    } catch {
      return "";
    }
  }

  /** Deletes every clip and returns how many there were. */
  clear(): number {
    fs.mkdirSync(this.dir, { recursive: true });
    let removed = 0;
    for (const name of fs.readdirSync(this.dir)) {
      if (!name.endsWith(".wav") && !name.endsWith(".part")) continue;
      fs.rmSync(path.join(this.dir, name), { force: true });
      if (name.endsWith(".wav")) removed += 1;
    }
    fs.writeFileSync(path.join(this.dir, "epoch"), randomUUID());
    return removed;
  }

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
