/**
 * A few lines of the song around where it is. Timed lyrics highlight the line being sung;
 * untimed ones just move along with the song.
 */
import { useEffect, useState } from "react";
import type { NowPlaying, TrackLyrics } from "@domain/screen";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { apiFetch } from "@app/apiClient";

const BEFORE = 2;
const AFTER = 4;

/** Index of the line being sung, or -1 before the first one. */
export function currentLine(lyrics: TrackLyrics, positionMs: number, durationMs: number): number {
  if (!lyrics.synced) {
    return Math.min(
      lyrics.lines.length - 1,
      Math.floor((positionMs / Math.max(1, durationMs)) * lyrics.lines.length)
    );
  }
  let index = -1;
  while (index + 1 < lyrics.lines.length && lyrics.lines[index + 1]!.atMs! <= positionMs) {
    index += 1;
  }
  return index;
}

function useLyrics(trackId: string): TrackLyrics | null {
  const [lyrics, setLyrics] = useState<TrackLyrics | null>(null);
  useEffect(() => {
    let cancelled = false;
    setLyrics(null);
    void apiFetch<TrackLyrics>("/api/spotify/lyrics").then((res) => {
      if (!cancelled && res.ok && res.data.trackId === trackId) setLyrics(res.data);
    });
    return () => {
      cancelled = true;
    };
  }, [trackId]);
  return lyrics;
}

export function LyricsView({
  locale,
  track,
  position,
}: {
  locale: SupportedLocale;
  track: NowPlaying;
  position: number;
}) {
  const lyrics = useLyrics(track.trackId);
  const t = (key: string) => defaultLocalizer.t(locale, key);
  if (!lyrics) return null;
  if (lyrics.lines.length === 0) {
    return <p className="party-muted party-caption">{t("nowPlaying.noLyrics")}</p>;
  }

  const at = currentLine(lyrics, position, track.durationMs);
  const from = Math.max(0, at - BEFORE);
  return (
    <div className="screen-lyrics">
      <ol aria-label={t("nowPlaying.lyrics")}>
        {lyrics.lines.slice(from, from + BEFORE + AFTER + 1).map((line, i) => {
          const index = from + i;
          const current = lyrics.synced && index === at;
          return (
            <li
              key={index}
              className={current ? "screen-lyrics__now" : undefined}
              aria-current={current ? "true" : undefined}
            >
              {line.text || "♪"}
            </li>
          );
        })}
      </ol>
      <span className="party-caption party-muted">{t("nowPlaying.lyricsFrom")}</span>
    </div>
  );
}
