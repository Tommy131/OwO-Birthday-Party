export type MusicTrackSource = "builtin" | "upload" | "url";
export type PlayMode = "sequence" | "loop_one" | "shuffle";

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  url: string;
  source: MusicTrackSource;
  addedAt: string;
}

export const BUILTIN_PARTY_TRACKS: MusicTrack[] = [
  {
    id: "builtin-lobby",
    title: "Lobby Lounge Mix",
    artist: "OwO Party OS",
    url: "/assets/games/audio/bgm-lobby.mp3",
    source: "builtin",
    addedAt: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "builtin-upbeat",
    title: "Celebration Groove",
    artist: "OwO Party OS",
    url: "/assets/games/audio/bgm-party-upbeat.mp3",
    source: "builtin",
    addedAt: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "builtin-undercover",
    title: "Speakeasy Noir",
    artist: "OwO Party OS",
    url: "/assets/games/audio/bgm-undercover.mp3",
    source: "builtin",
    addedAt: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "builtin-dawn",
    title: "Village Dawn",
    artist: "OwO Party OS",
    url: "/assets/games/audio/bgm-werewolf-day.mp3",
    source: "builtin",
    addedAt: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "builtin-night",
    title: "Midnight Howl",
    artist: "OwO Party OS",
    url: "/assets/games/audio/bgm-werewolf-night.mp3",
    source: "builtin",
    addedAt: "2026-12-01T00:00:00.000Z",
  },
];

export function validateAudioUrl(
  raw: string
): { ok: true; url: string } | { ok: false; reason: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, reason: "Audio URL is required." };
  }
  const lower = trimmed.toLowerCase();
  if (lower.startsWith("javascript:") || lower.startsWith("data:")) {
    return { ok: false, reason: "Unsupported audio URL scheme." };
  }
  if (trimmed.startsWith("/")) {
    if (trimmed.startsWith("//")) {
      return { ok: false, reason: "Protocol-relative URLs are not allowed." };
    }
    return { ok: true, url: trimmed };
  }
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === "https:" ||
      parsed.protocol === "http:" ||
      parsed.protocol === "blob:"
    ) {
      return { ok: true, url: trimmed };
    }
    return { ok: false, reason: "URL must use http(s), blob, or / path." };
  } catch {
    return { ok: false, reason: "Invalid audio URL format." };
  }
}

export function extractTitleFromFilename(filename: string): string {
  const withoutExt = filename.replace(/\.(mp3|wav|ogg|m4a|flac|aac|webm)$/i, "");
  const cleaned = withoutExt.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return cleaned || "Custom Track";
}

export function formatTimeSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) {
    return "00:00";
  }
  const rounded = Math.floor(sec);
  const mins = Math.floor(rounded / 60);
  const rem = rounded % 60;
  return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export function addTrackToPlaylist(
  tracks: MusicTrack[],
  track: MusicTrack
): MusicTrack[] {
  if (tracks.some((t) => t.id === track.id)) {
    return tracks;
  }
  return [...tracks, track];
}

export function removeTrackFromPlaylist(
  tracks: MusicTrack[],
  trackId: string
): MusicTrack[] {
  return tracks.filter((t) => t.id !== trackId);
}

export function getNextTrackIndex(
  currentIndex: number,
  total: number,
  mode: PlayMode,
  rand = Math.random()
): number {
  if (total <= 0) {
    return 0;
  }
  if (total === 1 || mode === "loop_one") {
    return Math.max(0, Math.min(total - 1, currentIndex));
  }
  if (mode === "shuffle") {
    const safeRand = Math.max(0, Math.min(0.999999, rand));
    const offset = 1 + Math.floor(safeRand * (total - 1));
    return (currentIndex + offset) % total;
  }
  return (currentIndex + 1) % total;
}

export function getPrevTrackIndex(currentIndex: number, total: number): number {
  if (total <= 0) {
    return 0;
  }
  return (currentIndex - 1 + total) % total;
}
