import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseSyncedLyrics } from "../../../server/features/spotify/domain/lyrics.js";
import { parseWordLyrics } from "../../../server/features/spotify/domain/wordLyrics.js";
import { parseNowPlaying } from "../../../server/features/spotify/domain/nowPlaying.js";
import {
  SpotifyError,
  type SpotifyPort,
} from "../../../server/features/spotify/infrastructure/spotifyClient.js";
import { createTestParty, type TestParty } from "../support/testApp.js";

const reply = {
  is_playing: true,
  progress_ms: 1000,
  item: {
    name: "Happy",
    duration_ms: 200000,
    artists: [{ name: "A" }, { name: "B" }],
    album: { name: "Album", images: [{ url: "https://i.scdn.co/image/x" }] },
    external_urls: { spotify: "https://open.spotify.com/track/x" },
  },
};

describe("Spotify now playing", () => {
  let party: TestParty;
  const exchanged: string[] = [];
  const queued: string[] = [];
  const asked: string[] = [];

  const port: SpotifyPort = {
    authorizeUrl: (state) => `https://accounts.spotify.test/authorize?state=${state}`,
    async exchangeCode(code) {
      exchanged.push(code);
      if (code === "bad") throw new SpotifyError(400, true);
      return {
        access_token: "access",
        expires_in: 3600,
        refresh_token: "refresh-secret",
        scope: "user-read-currently-playing user-modify-playback-state",
      };
    },
    refresh: async () => ({ access_token: "access", expires_in: 3600 }),
    currentlyPlaying: async () => reply,
    search: async () => ({
      tracks: {
        items: [
          {
            id: "A".repeat(22),
            name: "Cake Song",
            duration_ms: 1000,
            artists: [{ name: "B" }],
            album: { images: [] },
          },
        ],
      },
    }),
    async queue(_token, uri) {
      queued.push(uri);
    },
  };

  beforeEach(async () => {
    exchanged.length = 0;
    party = await createTestParty({
      guests: 2,
      config: { spotifyClientId: "id", spotifyClientSecret: "secret" },
      deps: {
        spotifyPort: port,
        lyricsPort: {
          async find(query) {
            asked.push(`${query.title}|${query.artist}`);
            return {
              duration: 200,
              instrumental: false,
              plainLyrics: null,
              syncedLyrics: "[00:01.00]line one\n[00:05.50]line two",
            };
          },
        },
      },
    });
  });

  afterEach(async () => {
    await party.close();
  });

  const startConnect = async () => {
    const res = await party.call(party.host, "GET", "/api/spotify/connect");
    expect(res.statusCode).toBe(302);
    return new URL(String(res.headers.location)).searchParams.get("state")!;
  };
  const callback = (state: string, code = "good") =>
    party.call(party.host, "GET", `/api/spotify/callback?state=${state}&code=${code}`);

  it("lets only the host change the app, and never sends the secret back", async () => {
    const url = "/api/spotify/app";
    const body = { clientId: "NewClient123", clientSecret: "TopSecret456" };
    for (const method of ["GET", "PUT", "DELETE"] as const) {
      expect((await party.call(party.guests[0]!, method, url, body)).statusCode).toBe(403);
    }
    expect((await party.call(party.host, "GET", url)).json().data).toMatchObject({
      clientId: "id",
      secretSet: true,
      source: "environment",
    });

    await callback(await startConnect());
    const saved = await party.call(party.host, "PUT", url, body);
    expect(saved.json().data).toMatchObject({ clientId: "NewClient123", source: "settings" });
    expect(saved.body).not.toContain("TopSecret456");
    const row = party.built.db
      .prepare("SELECT spotify_client_secret FROM system_settings WHERE id = 1")
      .get() as { spotify_client_secret: string };
    expect(row.spotify_client_secret).not.toContain("TopSecret456");
    // The account was connected to the other app.
    const connected = async () =>
      (await party.call(party.host, "GET", "/api/spotify")).json().data.connected;
    expect(await connected()).toBe(false);

    // An empty secret keeps the stored one, and the connection with it.
    await callback(await startConnect());
    const kept = await party.call(party.host, "PUT", url, { ...body, clientSecret: "" });
    expect(kept.statusCode).toBe(200);
    expect(await connected()).toBe(true);

    const other = { clientId: "AnotherClient1", clientSecret: "" };
    const refused = await party.call(party.host, "PUT", url, other);
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error.messageKey).toBe("spotifyApp.secretRequired");
    const invalid = await party.call(party.host, "PUT", url, { ...body, clientId: "no spaces!" });
    expect(invalid.json().error.messageKey).toBe("spotifyApp.invalid");

    const reset = await party.call(party.host, "DELETE", url);
    expect(reset.json().data).toMatchObject({ clientId: "id", source: "environment" });
    expect(await connected()).toBe(false);
  });

  it("connects the host once per state and stores the token encrypted", async () => {
    expect((await party.call(party.guests[0]!, "GET", "/api/spotify/connect")).statusCode).toBe(403);

    expect((await callback("forged")).headers.location).toBe("/settings?spotify=failed");
    expect(exchanged).toHaveLength(0);

    const state = await startConnect();
    expect((await callback(state)).headers.location).toBe("/settings?spotify=connected");
    expect((await callback(state)).headers.location).toBe("/settings?spotify=failed");
    expect(exchanged).toEqual(["good"]);

    const status = await party.call(party.host, "GET", "/api/spotify");
    expect(status.json().data).toEqual({
      configured: true,
      connected: true,
      problem: null,
      canQueue: true,
    });
    expect(status.body).not.toContain("refresh-secret");
    const row = party.built.db.prepare("SELECT refresh_token FROM spotify_link").get() as {
      refresh_token: string;
    };
    expect(row.refresh_token).not.toContain("refresh-secret");

    await party.call(party.host, "DELETE", "/api/spotify");
    expect((await party.call(party.host, "GET", "/api/spotify")).json().data.connected).toBe(false);
  });

  it("also looks while someone has the player or the page open, with no television on", async () => {
    await callback(await startConnect());
    const screen = async () => (await party.call(party.host, "GET", "/api/screen")).json().data;
    expect((await screen()).nowPlaying).toBeNull();

    // No party is scheduled here, so a guest's player counts too.
    expect((await party.call(party.guests[0]!, "POST", "/api/screen/watching", {})).statusCode).toBe(
      200
    );
    await expect
      .poll(async () => (await screen()).nowPlaying?.title, { timeout: 8000, interval: 250 })
      .toBe("Happy");
    // Looking at the page does not make a television appear, so phones stay as they are.
    expect(await screen()).toMatchObject({ online: false, speaking: false });
  }, 12_000);

  it("gives the screen the lyrics of the song it shows, and nobody else", async () => {
    expect((await party.call(party.guests[0]!, "GET", "/api/spotify/lyrics")).statusCode).toBe(403);
    // Nothing is playing yet, so nothing is looked up.
    const idle = await party.call(party.host, "GET", "/api/spotify/lyrics");
    expect(idle.json().data).toMatchObject({ lines: [] });
    expect(asked).toHaveLength(0);
  });

  it("lets a guest add a few songs to the queue and names them while they play", async () => {
    await callback(await startConnect());
    const [guest] = party.guests;
    const found = await party.call(guest!, "GET", "/api/spotify/search?q=cake");
    expect(found.json().data.tracks[0]).toMatchObject({ title: "Cake Song", artists: "B" });

    const add = (trackId: string) =>
      party.call(guest!, "POST", "/api/spotify/requests", { trackId });
    expect((await add("spotify:playlist:x")).statusCode).toBe(400);
    for (let i = 0; i < 3; i += 1) expect((await add("A".repeat(22))).statusCode).toBe(200);
    expect((await add("A".repeat(22))).statusCode).toBe(429);
    expect(queued).toEqual(Array(3).fill(`spotify:track:${"A".repeat(22)}`));

    // The host's switch closes requests for everyone.
    await party.call(party.host, "PATCH", "/api/screen/state", { requests: false });
    expect((await party.call(guest!, "GET", "/api/spotify/search?q=cake")).statusCode).toBe(403);
    expect(queued).toHaveLength(3);
  });

  it("reads word timings and gives up on anything it does not understand", () => {
    const document = [
      "version: '1.0'",
      "metadata:",
      "  title: x",
      "lines:",
      "- text: 'it''s two'",
      "  start_ms: 1000",
      "  end_ms: 3000",
      "  words:",
      "  - text: 'it''s '",
      "    start_ms: 1000",
      "  - text: two",
      "    start_ms: 2000",
      "plain: x",
    ].join("\n");
    expect(parseWordLyrics(document)).toEqual([
      {
        atMs: 1000,
        endMs: 3000,
        text: "it's two",
        words: [
          { atMs: 1000, text: "it's " },
          { atMs: 2000, text: "two" },
        ],
      },
    ]);
    expect(parseWordLyrics("lines:\n- text: |\n    block")).toEqual([]);
    expect(parseWordLyrics("nothing here")).toEqual([]);
  });

  it("reads timed lines in order and drops header tags", () => {
    expect(parseSyncedLyrics("[ar:someone]\n[00:05.5]b\n[00:01.00][01:00.00]a")).toEqual([
      { atMs: 1000, text: "a" },
      { atMs: 5500, text: "b" },
      { atMs: 60000, text: "a" },
    ]);
  });

  it("shows a track whether it plays or rests, and nothing else", () => {
    expect(parseNowPlaying(reply, 5)).toMatchObject({
      title: "Happy",
      artists: "A, B",
      imageUrl: "https://i.scdn.co/image/x",
      fetchedAtMs: 5,
      durationMs: 200000,
      playing: true,
    });
    expect(parseNowPlaying({ ...reply, is_playing: false }, 5)).toMatchObject({ playing: false });
    expect(parseNowPlaying({ ...reply, item: null }, 5)).toBeNull();
    expect(parseNowPlaying(null, 5)).toBeNull();
  });
});
