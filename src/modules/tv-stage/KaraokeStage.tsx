/** Karaoke: the words take the whole screen, with the song named small above them. */
import type { NowPlaying } from "@domain/screen";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import type { SharedPlayer } from "@modules/music-player/useSharedPlayer";
import { LyricsView } from "./LyricsView";
import { usePlaybackClock } from "./usePlaybackClock";

function Sing({ locale, song }: { locale: SupportedLocale; song: NowPlaying }) {
  const clock = usePlaybackClock(song);
  return (
    <>
      <header className="karaoke__song">
        {song.imageUrl ? <img src={song.imageUrl} alt={song.album} /> : null}
        <div>
          <h2 className="party-h2">{song.title}</h2>
          <p className="party-muted">
            {song.artists}
            {song.requestedBy
              ? ` · ${defaultLocalizer.t(locale, "songs.requestedBy", { name: song.requestedBy })}`
              : ""}
          </p>
        </div>
        <span className="party-caption">Spotify</span>
      </header>
      <LyricsView locale={locale} track={song} clock={clock} />
    </>
  );
}

export function KaraokeStage({ locale, player }: { locale: SupportedLocale; player: SharedPlayer }) {
  const song = player.screen?.nowPlaying ?? null;
  return (
    <section className="party-card karaoke">
      {song ? (
        <Sing locale={locale} song={song} />
      ) : (
        <p className="party-h2" role="status">
          {defaultLocalizer.t(locale, "screen.musicNone")}
        </p>
      )}
    </section>
  );
}
