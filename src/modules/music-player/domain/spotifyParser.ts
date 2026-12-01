import type {
  SpotifyMediaType,
  SpotifyQueueItem,
  SpotifySessionKind,
} from "@domain/types";

export interface ParsedSpotifyLink {
  type: SpotifyMediaType;
  id: string;
  spotifyUrl: string;
  embedUrl: string;
}

export interface ParsedSpotifySessionLink {
  sessionKind: SpotifySessionKind;
  sessionUrl: string;
  spotifyUri: string | null;
  spotifyCodeUrl: string | null;
}

export function buildSpotifyCodeSvgUrl(spotifyUri: string): string {
  return `https://scannables.scdn.co/uri/plain/svg/ffffff/black/640/${encodeURIComponent(spotifyUri)}`;
}

export function isLoopbackUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    return (
      host === "127.0.0.1" ||
      host === "localhost" ||
      host === "::1" ||
      host === "[::1]" ||
      host === "0.0.0.0"
    );
  } catch {
    return false;
  }
}

export interface CuratedSpotifyHit {
  id: string;
  url: string;
  title: string;
  artist: string;
  note: string;
}

const SPOTIFY_URI_RE = /^spotify:(track|album|playlist):([A-Za-z0-9]{22})$/;
const SPOTIFY_PATH_RE = /^\/(?:intl-[a-z-]+\/)?(track|album|playlist)\/([A-Za-z0-9]{22})\/?$/;

export function parseSpotifyInput(
  raw: string
): { ok: true; link: ParsedSpotifyLink } | { ok: false; reason: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, reason: "Spotify link or URI is required." };
  }

  const uriMatch = SPOTIFY_URI_RE.exec(trimmed);
  if (uriMatch) {
    const type = uriMatch[1] as SpotifyMediaType;
    const id = uriMatch[2]!;
    return {
      ok: true,
      link: {
        type,
        id,
        spotifyUrl: `https://open.spotify.com/${type}/${id}`,
        embedUrl: `https://open.spotify.com/embed/${type}/${id}?utm_source=generator&theme=0`,
      },
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: "Invalid Spotify link format." };
  }

  if (parsed.protocol !== "https:" || parsed.hostname.toLowerCase() !== "open.spotify.com") {
    return { ok: false, reason: "Only open.spotify.com URLs or spotify: URIs are accepted." };
  }

  const pathMatch = SPOTIFY_PATH_RE.exec(parsed.pathname);
  if (!pathMatch) {
    return { ok: false, reason: "Link must target a Spotify track, album, or playlist." };
  }

  const type = pathMatch[1] as SpotifyMediaType;
  const id = pathMatch[2]!;
  return {
    ok: true,
    link: {
      type,
      id,
      spotifyUrl: `https://open.spotify.com/${type}/${id}`,
      embedUrl: `https://open.spotify.com/embed/${type}/${id}?utm_source=generator&theme=0`,
    },
  };
}

const SPOTIFY_SHORT_PATH_RE = /^\/([A-Za-z0-9_-]{4,64})\/?$/;
const SPOTIFY_JAM_PATH_RE = /^\/(socialsession|jam)\/([A-Za-z0-9._-]{6,128})\/?$/;
const SAFE_QUERY_TOKEN_RE = /^[A-Za-z0-9._=-]{4,128}$/;

export function parseSpotifySessionLink(
  raw: string
): { ok: true; session: ParsedSpotifySessionLink } | { ok: false; reason: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, reason: "Spotify Jam or playlist link is required." };
  }

  const direct = parseSpotifyInput(trimmed);
  if (direct.ok) {
    let sessionUrl = direct.link.spotifyUrl;
    if (trimmed.startsWith("https://")) {
      try {
        const parsed = new URL(trimmed);
        const pt = parsed.searchParams.get("pt");
        if (direct.link.type === "playlist" && pt && SAFE_QUERY_TOKEN_RE.test(pt)) {
          sessionUrl = `${direct.link.spotifyUrl}?pt=${encodeURIComponent(pt)}`;
        }
      } catch {
        // keep canonical URL
      }
    }
    const spotifyUri = `spotify:${direct.link.type}:${direct.link.id}`;
    return {
      ok: true,
      session: {
        sessionKind: direct.link.type,
        sessionUrl,
        spotifyUri,
        spotifyCodeUrl: buildSpotifyCodeSvgUrl(spotifyUri),
      },
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: "Invalid Spotify Jam or playlist URL." };
  }

  const host = parsed.hostname.toLowerCase();
  if (parsed.protocol !== "https:") {
    return { ok: false, reason: "Spotify links must use HTTPS." };
  }

  if (host === "spotify.link" && SPOTIFY_SHORT_PATH_RE.test(parsed.pathname)) {
    const slug = SPOTIFY_SHORT_PATH_RE.exec(parsed.pathname)![1]!;
    return {
      ok: true,
      session: {
        sessionKind: "jam",
        sessionUrl: `https://spotify.link/${slug}`,
        spotifyUri: null,
        spotifyCodeUrl: null,
      },
    };
  }

  if (host === "open.spotify.com") {
    const jamMatch = SPOTIFY_JAM_PATH_RE.exec(parsed.pathname);
    if (jamMatch) {
      const si = parsed.searchParams.get("si");
      const canonical = `https://open.spotify.com/${jamMatch[1]}/${jamMatch[2]}${
        si && SAFE_QUERY_TOKEN_RE.test(si) ? `?si=${encodeURIComponent(si)}` : ""
      }`;
      return {
        ok: true,
        session: {
          sessionKind: "jam",
          sessionUrl: canonical,
          spotifyUri: null,
          spotifyCodeUrl: null,
        },
      };
    }
  }

  return {
    ok: false,
    reason: "Unsupported Spotify Jam or playlist link format.",
  };
}

export function buildSpotifyQrUrl(
  origin: string,
  opts: { demoMode: boolean; roomCode?: string | null | undefined }
): string {
  const cleanOrigin = origin.replace(/\/+$/, "");
  if (!opts.demoMode && opts.roomCode) {
    return `${cleanOrigin}/jukebox/${encodeURIComponent(opts.roomCode)}?spotify=1`;
  }
  return `${cleanOrigin}/?demo=1&spotify=1`;
}

export function sortSpotifyQueue(items: SpotifyQueueItem[]): SpotifyQueueItem[] {
  return [...items].sort((a, b) => {
    const voteDiff = b.voterIds.length - a.voterIds.length;
    if (voteDiff !== 0) return voteDiff;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export const CURATED_SPOTIFY_HITS: CuratedSpotifyHit[] = [
  {
    id: "hit-uptown",
    url: "https://open.spotify.com/track/32OlwWuMpZ6b0aN2RZOeMS",
    title: "Uptown Funk",
    artist: "Mark Ronson ft. Bruno Mars",
    note: "Birthday floor anthem!",
  },
  {
    id: "hit-blinding",
    url: "https://open.spotify.com/track/0VjIjW4GlUZAMYd2vXMi3b",
    title: "Blinding Lights",
    artist: "The Weeknd",
    note: "Neon midnight synth",
  },
  {
    id: "hit-shape",
    url: "https://open.spotify.com/track/7qiZfU4dY1lWllzX7mPBI3",
    title: "Shape of You",
    artist: "Ed Sheeran",
    note: "Group sing-along vibe",
  },
  {
    id: "hit-despacito",
    url: "https://open.spotify.com/track/6habFhsOp2NvshLv26DqMb",
    title: "Despacito",
    artist: "Luis Fonsi & Daddy Yankee",
    note: "Dance floor ignition",
  },
];
