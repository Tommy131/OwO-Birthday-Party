export type SpotifyMediaType = "track" | "album" | "playlist";
export type SpotifySessionKind = "jam" | "playlist" | "album" | "track";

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

export interface SpotifySessionRecord {
  sessionUrl: string;
  sessionKind: SpotifySessionKind;
  spotifyUri: string | null;
  spotifyCodeUrl: string | null;
  label: string;
  updatedByName: string;
  updatedAt: string;
}

export function buildSpotifyCodeSvgUrl(spotifyUri: string): string {
  return `https://scannables.scdn.co/uri/plain/svg/ffffff/black/640/${encodeURIComponent(spotifyUri)}`;
}

export interface SpotifyQueueRecord {
  id: string;
  spotifyType: SpotifyMediaType;
  spotifyId: string;
  spotifyUrl: string;
  embedUrl: string;
  title: string;
  artist: string;
  thumbnailUrl: string | null;
  note: string;
  addedByUserId: string;
  addedByName: string;
  voterIds: string[];
  createdAt: string;
}

export interface SpotifyResolvedMetadata {
  title: string | null;
  artist: string | null;
  thumbnailUrl: string | null;
}

export interface SpotifyMetadataPort {
  resolve(canonicalSpotifyUrl: string): Promise<SpotifyResolvedMetadata>;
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
    return { ok: false, reason: "Invalid Spotify URL or URI." };
  }

  if (parsed.protocol !== "https:" || parsed.hostname.toLowerCase() !== "open.spotify.com") {
    return { ok: false, reason: "Only https://open.spotify.com/... or spotify:... URIs are supported." };
  }

  const pathMatch = SPOTIFY_PATH_RE.exec(parsed.pathname);
  if (!pathMatch) {
    return { ok: false, reason: "URL must point to a Spotify track, album, or playlist." };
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
    return { ok: false, reason: "Spotify Jam or playlist share link is required." };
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
    reason:
      "Use a Spotify Jam invite (spotify.link / socialsession), collaborative playlist link, or track URI.",
  };
}
