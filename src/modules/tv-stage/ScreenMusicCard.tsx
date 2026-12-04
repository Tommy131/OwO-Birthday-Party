/** What the party is listening to: the in-app player's track and the Spotify Jam invite. */
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { QrCodeCard } from "@modules/music-player/components/QrCodeCard";
import type { SharedPlayer } from "@modules/music-player/useSharedPlayer";
import { MusicNowPlaying } from "./MusicNowPlaying";

export function ScreenMusicCard({
  locale,
  player,
  compact,
}: {
  locale: SupportedLocale;
  player: SharedPlayer;
  /** Just the song: no lyrics and no Jam code. */
  compact?: boolean | undefined;
}) {
  const t = (key: string) => defaultLocalizer.t(locale, key);
  const jam = player.state?.jam ?? null;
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
      {jam && !compact ? (
        <QrCodeCard
          locale={locale}
          compact
          url={jam.url}
          title={jam.label || t("spotify.jamActiveTitle")}
          subtitle={t("spotify.jamSubtitle")}
        />
      ) : null}
    </section>
  );
}
