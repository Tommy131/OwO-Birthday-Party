import { describe, expect, it } from "vitest";
import {
  BUILTIN_PARTY_TRACKS,
  addTrackToPlaylist,
  extractTitleFromFilename,
  formatTimeSeconds,
  getNextTrackIndex,
  getPrevTrackIndex,
  removeTrackFromPlaylist,
  validateAudioUrl,
  type MusicTrack,
} from "@modules/music-player/domain/playlistLogic";

function makeCustomTrack(id: string, title: string, url: string): MusicTrack {
  return {
    id,
    title,
    artist: "Host",
    url,
    source: "url",
    addedAt: "2026-12-01T00:00:00.000Z",
  };
}

describe("Global Background Music Player Logic", () => {
  it("validates allowed audio URLs and rejects unsafe schemes", () => {
    expect(validateAudioUrl("/assets/games/audio/bgm-lobby.mp3")).toEqual({
      ok: true,
      url: "/assets/games/audio/bgm-lobby.mp3",
    });
    expect(validateAudioUrl("https://cdn.example.com/party.mp3")).toEqual({
      ok: true,
      url: "https://cdn.example.com/party.mp3",
    });
    expect(validateAudioUrl("blob:http://127.0.0.1:5174/abc-123")).toEqual({
      ok: true,
      url: "blob:http://127.0.0.1:5174/abc-123",
    });

    expect(validateAudioUrl("").ok).toBe(false);
    expect(validateAudioUrl("javascript:alert(1)").ok).toBe(false);
    expect(validateAudioUrl("data:audio/mp3;base64,AAAA").ok).toBe(false);
    expect(validateAudioUrl("//evil.example/a.mp3").ok).toBe(false);
  });

  it("extracts readable track titles and formats timestamps", () => {
    expect(extractTitleFromFilename("01_Happy-Birthday_Mix.mp3")).toBe("01 Happy Birthday Mix");
    expect(extractTitleFromFilename("club_night.flac")).toBe("club night");
    expect(formatTimeSeconds(0)).toBe("00:00");
    expect(formatTimeSeconds(125.9)).toBe("02:05");
    expect(formatTimeSeconds(Number.NaN)).toBe("00:00");
  });

  it("manages playlist additions, removals, and next/prev track stepping", () => {
    let list = [...BUILTIN_PARTY_TRACKS];
    const custom = makeCustomTrack("c-1", "My Mix", "https://example.com/mix.mp3");
    list = addTrackToPlaylist(list, custom);
    expect(list.some((t) => t.id === "c-1")).toBe(true);
    // Idempotent duplicate add guard
    expect(addTrackToPlaylist(list, custom)).toHaveLength(list.length);

    expect(getNextTrackIndex(0, list.length, "sequence")).toBe(1);
    expect(getNextTrackIndex(list.length - 1, list.length, "sequence")).toBe(0);
    expect(getNextTrackIndex(2, list.length, "loop_one")).toBe(2);
    expect(getNextTrackIndex(0, list.length, "shuffle", 0.5)).not.toBe(0);
    expect(getPrevTrackIndex(0, list.length)).toBe(list.length - 1);

    list = removeTrackFromPlaylist(list, "c-1");
    expect(list.some((t) => t.id === "c-1")).toBe(false);
  });
});
