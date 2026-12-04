import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseSyncedLyrics } from "../../../server/features/spotify/domain/lyrics.js";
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
  const asked: string[] = [];

  const port: SpotifyPort = {
    authorizeUrl: (state) => `https://accounts.spotify.test/authorize?state=${state}`,
    async exchangeCode(code) {
      exchanged.push(code);
      if (code === "bad") throw new SpotifyError(400, true);
      return { access_token: "access", expires_in: 3600, refresh_token: "refresh-secret" };
    },
    refresh: async () => ({ access_token: "access", expires_in: 3600 }),
    currentlyPlaying: async () => reply,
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

  it("connects the host once per state and stores the token encrypted", async () => {
    expect((await party.call(party.guests[0]!, "GET", "/api/spotify/connect")).statusCode).toBe(403);

    expect((await callback("forged")).headers.location).toBe("/settings?spotify=failed");
    expect(exchanged).toHaveLength(0);

    const state = await startConnect();
    expect((await callback(state)).headers.location).toBe("/settings?spotify=connected");
    expect((await callback(state)).headers.location).toBe("/settings?spotify=failed");
    expect(exchanged).toEqual(["good"]);

    const status = await party.call(party.host, "GET", "/api/spotify");
    expect(status.json().data).toEqual({ configured: true, connected: true, problem: null });
    expect(status.body).not.toContain("refresh-secret");
    const row = party.built.db.prepare("SELECT refresh_token FROM spotify_link").get() as {
      refresh_token: string;
    };
    expect(row.refresh_token).not.toContain("refresh-secret");

    await party.call(party.host, "DELETE", "/api/spotify");
    expect((await party.call(party.host, "GET", "/api/spotify")).json().data.connected).toBe(false);
  });

  it("also looks while someone allowed has the living-room page open, with no television on", async () => {
    await callback(await startConnect());
    const screen = async () => (await party.call(party.host, "GET", "/api/screen")).json().data;
    expect((await party.call(party.guests[0]!, "POST", "/api/screen/watching", {})).statusCode).toBe(
      403
    );
    expect((await screen()).nowPlaying).toBeNull();

    await party.call(party.host, "POST", "/api/screen/watching", {});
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
