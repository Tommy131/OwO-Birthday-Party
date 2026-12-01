import { describe, expect, it } from "vitest";
import {
  detectAudioMagic,
  normalizeJamUrl,
  normalizeTrackUrl,
  parseByteRange,
} from "../../../server/features/party-player/domain/media";
import {
  SPEAKER_TTL_MS,
  applyCommand,
  applyTrackEnded,
  expireSpeaker,
  initialPlayerState,
  positionAt,
} from "../../../server/features/party-player/domain/playerState";

const IDS = ["a", "b", "c"];
const start = { ...initialPlayerState(1_000), trackId: "a" };

describe("shared player state", () => {
  it("advances the position only while playing and caps it at the duration", () => {
    expect(positionAt(start, 9_000)).toBe(0);
    const playing = applyCommand(start, { action: "play" }, IDS, 1_000, 0);
    expect(positionAt(playing, 5_000)).toBe(4);
    expect(positionAt({ ...playing, durationSec: 2 }, 5_000)).toBe(2);
    const paused = applyCommand(playing, { action: "pause" }, IDS, 5_000, 0);
    expect(positionAt(paused, 60_000)).toBe(4);
    expect(paused.revision).toBe(start.revision + 2);
  });

  it("moves through the list and honours loop and shuffle when a track ends", () => {
    expect(applyCommand(start, { action: "prev" }, IDS, 0, 0).trackId).toBe("c");
    const playing = applyCommand(start, { action: "play" }, IDS, 0, 0);
    expect(applyTrackEnded(playing, "a", IDS, 10, 0).trackId).toBe("b");
    expect(applyTrackEnded(playing, "b", IDS, 10, 0)).toBe(playing);
    expect(applyTrackEnded({ ...playing, playMode: "loop_one" }, "a", IDS, 10, 0).trackId).toBe("a");
    expect(
      applyTrackEnded({ ...playing, playMode: "shuffle" }, "a", IDS, 10, 0.99).trackId
    ).toBe("c");
  });

  it("drops a silent speaker and pauses where it was last heard", () => {
    const speaker = { deviceId: "d", userId: "u", name: "TV", lastSeenMs: 4_000 };
    const playing = { ...applyCommand(start, { action: "play" }, IDS, 1_000, 0), speaker };
    expect(expireSpeaker(playing, 4_000 + SPEAKER_TTL_MS)).toBe(playing);
    const expired = expireSpeaker(playing, 4_001 + SPEAKER_TTL_MS);
    expect(expired).toMatchObject({ speaker: null, isPlaying: false, positionSec: 3 });
  });
});

describe("shared player media rules", () => {
  it("detects audio by content", () => {
    expect(detectAudioMagic(Buffer.from("OggS00000000"))?.ext).toBe("ogg");
    expect(detectAudioMagic(Buffer.from("RIFF0000WAVE"))?.ext).toBe("wav");
    expect(detectAudioMagic(Buffer.from([0xff, 0xfb, 0x90, 0, 0, 0, 0, 0, 0, 0, 0, 0]))?.ext).toBe("mp3");
    expect(detectAudioMagic(Buffer.from([0xff, 0xf1, 0x50, 0, 0, 0, 0, 0, 0, 0, 0, 0]))?.ext).toBe("aac");
    expect(detectAudioMagic(Buffer.from("<html></html>"))).toBeNull();
  });

  it("accepts only https or same-origin track URLs", () => {
    expect(normalizeTrackUrl("/assets/a.mp3")).toBe("/assets/a.mp3");
    expect(normalizeTrackUrl("https://cdn.example/a.mp3")).toBe("https://cdn.example/a.mp3");
    for (const bad of ["http://x/a.mp3", "//evil/a.mp3", "/\\evil", "javascript:alert(1)", "data:x"]) {
      expect(normalizeTrackUrl(bad)).toBeNull();
    }
  });

  it("canonicalises Jam links and refuses other Spotify links", () => {
    expect(normalizeJamUrl("https://spotify.link/AbCd1234?x=1")).toBe("https://spotify.link/AbCd1234");
    expect(normalizeJamUrl("https://open.spotify.com/socialsession/abcDEF123?si=xyz999&pt=no")).toBe(
      "https://open.spotify.com/socialsession/abcDEF123?si=xyz999"
    );
    for (const bad of [
      "https://open.spotify.com/track/32OlwWuMpZ6b0aN2RZOeMS",
      "https://spotify.link.evil.example/abcd1234",
      "http://spotify.link/abcd1234",
      "not a url",
    ]) {
      expect(normalizeJamUrl(bad)).toBeNull();
    }
  });

  it("parses single byte ranges", () => {
    expect(parseByteRange(undefined, 100)).toBeNull();
    expect(parseByteRange("bytes=0-", 100)).toEqual({ start: 0, end: 99 });
    expect(parseByteRange("bytes=-10", 100)).toEqual({ start: 90, end: 99 });
    expect(parseByteRange("bytes=5-500", 100)).toEqual({ start: 5, end: 99 });
    expect(parseByteRange("bytes=100-", 100)).toBe("unsatisfiable");
  });
});
