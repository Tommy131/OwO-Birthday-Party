/** The one connected Spotify account. Its refresh token is stored encrypted. */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

const IV_BYTES = 12;
const TAG_BYTES = 16;

export class SpotifyLinkStore {
  private readonly key: Buffer;

  constructor(
    private readonly db: DatabaseSync,
    secret: string
  ) {
    this.key = createHash("sha256").update(`spotify-link:${secret}`).digest();
  }

  /** `null` when nobody is connected, or the session secret changed since. */
  load(): string | null {
    const row = this.db.prepare("SELECT refresh_token FROM spotify_link WHERE id = 1").get() as
      | { refresh_token: string }
      | undefined;
    if (!row) return null;
    try {
      const data = Buffer.from(row.refresh_token, "base64");
      const decipher = createDecipheriv("aes-256-gcm", this.key, data.subarray(0, IV_BYTES));
      decipher.setAuthTag(data.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
      return Buffer.concat([
        decipher.update(data.subarray(IV_BYTES + TAG_BYTES)),
        decipher.final(),
      ]).toString("utf8");
    } catch {
      return null;
    }
  }

  save(refreshToken: string): void {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    const secret = Buffer.concat([cipher.update(refreshToken, "utf8"), cipher.final()]);
    this.db
      .prepare(
        `INSERT INTO spotify_link (id, refresh_token, updated_at) VALUES (1, ?, ?)
         ON CONFLICT(id) DO UPDATE SET refresh_token = excluded.refresh_token,
           updated_at = excluded.updated_at`
      )
      .run(Buffer.concat([iv, cipher.getAuthTag(), secret]).toString("base64"), new Date().toISOString());
  }

  clear(): void {
    this.db.prepare("DELETE FROM spotify_link WHERE id = 1").run();
  }
}
