/** What the party is listening to: the song on Spotify, or else the party player's track. */
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import type { SharedPlayer } from "@modules/music-player/useSharedPlayer";
import { MusicNowPlaying } from "./MusicNowPlaying";

export function ScreenMusicCard({
  locale,
  player,
  compact,
}: {
  locale: SupportedLocale;
  player: SharedPlayer;
  /** Just the song, without lyrics. */
  compact?: boolean | undefined;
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
        compact={compact}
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
