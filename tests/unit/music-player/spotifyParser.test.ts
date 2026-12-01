import { describe, expect, it } from "vitest";
import {
  buildSpotifyCodeSvgUrl,
  buildSpotifyQrUrl,
  isLoopbackUrl,
  parseSpotifyInput,
  parseSpotifySessionLink,
  sortSpotifyQueue,
} from "../../../src/modules/music-player/domain/spotifyParser";
import type { SpotifyQueueItem } from "../../../src/domain/types";

describe("Spotify QR Jukebox parser & queue helpers", () => {
  it("parses open.spotify.com URLs (including intl prefix & query params) and spotify: URIs", () => {
    const res1 = parseSpotifyInput(
      "https://open.spotify.com/intl-de/track/32OlwWuMpZ6b0aN2RZOeMS?si=98765"
    );
    expect(res1.ok).toBe(true);
    if (res1.ok) {
      expect(res1.link.type).toBe("track");
      expect(res1.link.id).toBe("32OlwWuMpZ6b0aN2RZOeMS");
      expect(res1.link.embedUrl).toBe(
        "https://open.spotify.com/embed/track/32OlwWuMpZ6b0aN2RZOeMS?utm_source=generator&theme=0"
      );
    }

    const res2 = parseSpotifyInput("spotify:playlist:37i9dQZF1DXcBWIGoYBM5M");
    expect(res2.ok).toBe(true);
    if (res2.ok) {
      expect(res2.link.type).toBe("playlist");
      expect(res2.link.spotifyUrl).toBe(
        "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M"
      );
    }
  });

  it("rejects non-Spotify URLs and unsafe schemes", () => {
    expect(parseSpotifyInput("javascript:alert(1)").ok).toBe(false);
    expect(parseSpotifyInput("https://evil.example/track/32OlwWuMpZ6b0aN2RZOeMS").ok).toBe(false);
    expect(parseSpotifyInput("https://open.spotify.com/user/someone").ok).toBe(false);
  });

  it("builds mobile scan QR deep-link URLs and sorts queue by votes desc then newest", () => {
    expect(buildSpotifyQrUrl("https://party.example.com/", { demoMode: true })).toBe(
      "https://party.example.com/?demo=1&spotify=1"
    );
    expect(
      buildSpotifyQrUrl("https://party.example.com", { demoMode: false, roomCode: "BDAY26" })
    ).toBe("https://party.example.com/jukebox/BDAY26?spotify=1");

    const base: SpotifyQueueItem = {
      id: "1",
      spotifyType: "track",
      spotifyId: "32OlwWuMpZ6b0aN2RZOeMS",
      spotifyUrl: "https://open.spotify.com/track/32OlwWuMpZ6b0aN2RZOeMS",
      embedUrl: "https://open.spotify.com/embed/track/32OlwWuMpZ6b0aN2RZOeMS?utm_source=generator&theme=0",
      title: "Track A",
      artist: "Artist",
      thumbnailUrl: null,
      note: "",
      addedByUserId: "u1",
      addedByName: "Host",
      voterIds: ["u1"],
      createdAt: "2026-12-01T00:00:00.000Z",
    };
    const sorted = sortSpotifyQueue([
      base,
      { ...base, id: "2", title: "Track B", voterIds: ["u1", "u2"], createdAt: "2026-12-01T00:01:00.000Z" },
    ]);
    expect(sorted[0]?.id).toBe("2");
  });

  it("parses Spotify Jam & collaborative playlist links, builds official Spotify Code SVG URLs, and detects loopback hosts", () => {
    const jam = parseSpotifySessionLink("https://spotify.link/partyJam2026");
    expect(jam.ok).toBe(true);
    if (jam.ok) {
      expect(jam.session.sessionKind).toBe("jam");
      expect(jam.session.sessionUrl).toBe("https://spotify.link/partyJam2026");
      expect(jam.session.spotifyCodeUrl).toBeNull();
    }

    const social = parseSpotifySessionLink("https://open.spotify.com/socialsession/abcDEF123?si=xyz999");
    expect(social.ok).toBe(true);
    if (social.ok) {
      expect(social.session.sessionKind).toBe("jam");
      expect(social.session.sessionUrl).toBe("https://open.spotify.com/socialsession/abcDEF123?si=xyz999");
    }

    const collab = parseSpotifySessionLink(
      "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?pt=secretPt123&si=stripMe"
    );
    expect(collab.ok).toBe(true);
    if (collab.ok) {
      expect(collab.session.sessionKind).toBe("playlist");
      expect(collab.session.sessionUrl).toBe(
        "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?pt=secretPt123"
      );
      expect(collab.session.spotifyUri).toBe("spotify:playlist:37i9dQZF1DXcBWIGoYBM5M");
      expect(collab.session.spotifyCodeUrl).toBe(
        buildSpotifyCodeSvgUrl("spotify:playlist:37i9dQZF1DXcBWIGoYBM5M")
      );
    }

    expect(isLoopbackUrl("http://127.0.0.1:5174/?demo=1&spotify=1")).toBe(true);
    expect(isLoopbackUrl("http://localhost:3000/jukebox/BDAY26")).toBe(true);
    expect(isLoopbackUrl("http://192.168.1.25:3000/jukebox/BDAY26")).toBe(false);
    expect(isLoopbackUrl("https://open.spotify.com/track/32OlwWuMpZ6b0aN2RZOeMS")).toBe(false);
  });
});
