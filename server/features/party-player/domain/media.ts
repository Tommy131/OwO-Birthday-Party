export interface DetectedAudio {
  ext: "mp3" | "wav" | "ogg" | "flac" | "m4a" | "aac";
  mime: string;
}

/** Identifies audio by magic bytes; the client's file name and MIME type are not trusted. */
export function detectAudioMagic(buf: Uint8Array): DetectedAudio | null {
  if (buf.length < 12) {
    return null;
  }
  const ascii = (from: number, to: number) => String.fromCharCode(...buf.subarray(from, to));
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WAVE") {
    return { ext: "wav", mime: "audio/wav" };
  }
  if (ascii(0, 4) === "OggS") {
    return { ext: "ogg", mime: "audio/ogg" };
  }
  if (ascii(0, 4) === "fLaC") {
    return { ext: "flac", mime: "audio/flac" };
  }
  if (ascii(4, 8) === "ftyp") {
    return { ext: "m4a", mime: "audio/mp4" };
  }
  if (ascii(0, 3) === "ID3") {
    return { ext: "mp3", mime: "audio/mpeg" };
  }
  const first = buf[0]!;
  const second = buf[1]!;
  if (first === 0xff && (second & 0xf6) === 0xf0) {
    return { ext: "aac", mime: "audio/aac" };
  }
  if (first === 0xff && (second & 0xe0) === 0xe0 && (second & 0x06) !== 0) {
    return { ext: "mp3", mime: "audio/mpeg" };
  }
  return null;
}

/** Only https or same-origin paths: the app is served over https, so http audio would be blocked. */
export function normalizeTrackUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.startsWith("/")) {
    return trimmed.startsWith("//") || trimmed.includes("\\") ? null : trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export type ByteRange = { start: number; end: number } | "unsatisfiable" | null;

/** Parses a single `Range: bytes=` header. `null` means "send the whole file". */
export function parseByteRange(header: string | undefined, size: number): ByteRange {
  const match = header ? /^bytes=(\d*)-(\d*)$/.exec(header.trim()) : null;
  if (!match || (match[1] === "" && match[2] === "")) {
    return null;
  }
  let start: number;
  let end: number;
  if (match[1] === "") {
    start = Math.max(0, size - Number(match[2]));
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === "" ? size - 1 : Math.min(Number(match[2]), size - 1);
  }
  return start > end || start >= size ? "unsatisfiable" : { start, end };
}

const JAM_SHORT_PATH_RE = /^\/([A-Za-z0-9_-]{4,64})\/?$/;
const JAM_PATH_RE = /^\/(socialsession|jam)\/([A-Za-z0-9._-]{6,128})\/?$/;
const SAFE_TOKEN_RE = /^[A-Za-z0-9._=-]{4,128}$/;

/** Accepts Spotify Jam invite links only and returns their canonical form. */
export function normalizeJamUrl(raw: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || parsed.port !== "") {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  if (host === "spotify.link") {
    const short = JAM_SHORT_PATH_RE.exec(parsed.pathname);
    return short ? `https://spotify.link/${short[1]}` : null;
  }
  if (host !== "open.spotify.com") {
    return null;
  }
  const jam = JAM_PATH_RE.exec(parsed.pathname);
  if (!jam) {
    return null;
  }
  const si = parsed.searchParams.get("si");
  const query = si && SAFE_TOKEN_RE.test(si) ? `?si=${encodeURIComponent(si)}` : "";
  return `https://open.spotify.com/${jam[1]}/${jam[2]}${query}`;
}
