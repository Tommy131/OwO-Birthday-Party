/** What the party is listening to: the song on Spotify, or else the party player's track. */
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import type { SharedPlayer } from "@modules/music-player/useSharedPlayer";
import { MusicNowPlaying } from "./MusicNowPlaying";

export function ScreenMusicCard({
  locale,
  player,
}: {
  locale: SupportedLocale;
  player: SharedPlayer;
}) {
  const t = (key: string) => defaultLocalizer.t(locale, key);
  const track = player.state?.isPlaying
    ? player.tracks.find((item) => item.id === player.state?.trackId)
    : undefined;

  return (
    <section className="party-card screen-music">
      <h2 className="party-h2">{t("screen.musicTitle")}</h2>
      <MusicNowPlaying
        locale={locale}
        player={player}
        fallback={
          <p role="status">
            <strong>{track?.title ?? t("screen.musicNone")}</strong>
            {track ? (
              <>
                <br />
                <span className="party-muted">{track.artist}</span>
              </>
            ) : null}
          </p>
        }
      />
    </section>
  );
}
