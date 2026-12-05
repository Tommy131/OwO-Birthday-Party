/** The song on the host's Spotify: cover, whether it plays or rests, and how far it is. */
import { useEffect, useState } from "react";
import type { NowPlaying } from "@domain/screen";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { PartyIcon } from "@core/ui/icons";
import { LyricsView } from "./LyricsView";
import { Waveform } from "./Waveform";
import { usePlaybackClock } from "./usePlaybackClock";

const TICK_MS = 500;

export function formatTrackTime(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** The position for the bar and the times, refreshed twice a second. */
function useShownPosition(track: NowPlaying, clock: () => number): number {
  const [position, setPosition] = useState(clock);

  useEffect(() => {
    const update = () => setPosition(clock());
    update();
    if (!track.playing) return;
    const timer = window.setInterval(update, TICK_MS);
    return () => window.clearInterval(timer);
  }, [track, clock]);

  return position;
}

export function SpotifyNowPlaying({
  locale,
  track,
  lyrics,
  wave,
}: {
  locale: SupportedLocale;
  track: NowPlaying;
  lyrics: boolean;
  /** Show the wave where the host switched the words off. */
  wave: boolean;
}) {
  const t = (key: string) => defaultLocalizer.t(locale, key);
  const clock = usePlaybackClock(track);
  const position = useShownPosition(track, clock);

  return (
    <div className="screen-music__spotify">
      {track.imageUrl ? <img src={track.imageUrl} alt={track.album} /> : null}
      <div className="screen-music__info">
        <p role="status">
          <strong title={track.title}>{track.title}</strong>
          <br />
          <span className="party-muted" title={track.artists}>
            {track.artists}
          </span>
        </p>
        {track.requestedBy ? (
          <span className="party-badge party-badge--ok screen-music__requested">
            {defaultLocalizer.t(locale, "songs.requestedBy", { name: track.requestedBy })}
          </span>
        ) : null}
        <span className={`party-badge ${track.playing ? "party-badge--playing" : ""}`}>
          <PartyIcon name={track.playing ? "play" : "pause"} size={12} />
          {t(track.playing ? "nowPlaying.playing" : "nowPlaying.paused")}
        </span>
        <progress aria-label={t("screen.musicTitle")} max={track.durationMs} value={position} />
        <p className="screen-music__times party-mono">
          <span>{formatTrackTime(position)}</span>
          <span>{formatTrackTime(track.durationMs)}</span>
        </p>
        {track.url ? (
          <a className="party-caption" href={track.url} target="_blank" rel="noreferrer">
            Spotify
          </a>
        ) : (
          <span className="party-caption">Spotify</span>
        )}
      </div>
      {lyrics ? (
        <LyricsView locale={locale} track={track} clock={clock} />
      ) : wave ? (
        <div className="screen-lyrics screen-lyrics--wave">
          <Waveform seed={track.trackId} playing={track.playing} clock={clock} variant="stage" />
        </div>
      ) : null}
    </div>
  );
}
