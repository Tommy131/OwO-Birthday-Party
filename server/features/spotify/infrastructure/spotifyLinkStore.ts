/** The one connected Spotify account. Its refresh token is stored encrypted. */
import type { DatabaseSync } from "node:sqlite";
import { SecretBox } from "../../../framework/secretBox.js";

export class SpotifyLinkStore {
  private readonly box: SecretBox;

  constructor(
    private readonly db: DatabaseSync,
    secret: string
  ) {
    this.box = new SecretBox(secret, "spotify-link");
  }

  /** `null` when nobody is connected, or the session secret changed since. */
  load(): string | null {
    const row = this.db.prepare("SELECT refresh_token FROM spotify_link WHERE id = 1").get() as
      | { refresh_token: string }
      | undefined;
    return row ? this.box.open(row.refresh_token) : null;
  }

  save(refreshToken: string): void {
    this.db
      .prepare(
        `INSERT INTO spotify_link (id, refresh_token, updated_at) VALUES (1, ?, ?)
         ON CONFLICT(id) DO UPDATE SET refresh_token = excluded.refresh_token,
           updated_at = excluded.updated_at`
      )
      .run(this.box.seal(refreshToken), new Date().toISOString());
  }

  clear(): void {
    this.db.prepare("DELETE FROM spotify_link WHERE id = 1").run();
  }
}
