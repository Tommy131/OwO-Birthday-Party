/**
 * The Spotify app the host entered in the settings; it wins over the one in the environment.
 * The client secret is stored encrypted.
 */
import type { DatabaseSync } from "node:sqlite";
import { SecretBox } from "../../../framework/secretBox.js";

export interface SpotifyAppCredentials {
  clientId: string;
  clientSecret: string;
}

export class SpotifyCredentialsStore {
  private readonly box: SecretBox;

  constructor(
    private readonly db: DatabaseSync,
    secret: string,
    private readonly environment: SpotifyAppCredentials
  ) {
    this.box = new SecretBox(secret, "spotify-app");
  }

  /** What was saved in the settings; `null` when nothing readable is stored. */
  saved(): SpotifyAppCredentials | null {
    const row = this.db
      .prepare("SELECT spotify_client_id, spotify_client_secret FROM system_settings WHERE id = 1")
      .get() as
      | { spotify_client_id: string | null; spotify_client_secret: string | null }
      | undefined;
    if (!row?.spotify_client_id || !row.spotify_client_secret) return null;
    const clientSecret = this.box.open(row.spotify_client_secret);
    return clientSecret ? { clientId: row.spotify_client_id, clientSecret } : null;
  }

  current(): SpotifyAppCredentials {
    return this.saved() ?? this.environment;
  }

  save(credentials: SpotifyAppCredentials): void {
    this.write(credentials.clientId, this.box.seal(credentials.clientSecret));
  }

  /** Back to the environment's values. */
  clear(): void {
    this.write(null, null);
  }

  private write(clientId: string | null, sealedSecret: string | null): void {
    this.db
      .prepare(
        "UPDATE system_settings SET spotify_client_id = ?, spotify_client_secret = ? WHERE id = 1"
      )
      .run(clientId, sealedSecret);
  }
}
