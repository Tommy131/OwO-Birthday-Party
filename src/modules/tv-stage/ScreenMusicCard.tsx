/** What the party is listening to: the in-app player's track and the Spotify Jam invite. */
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { QrCodeCard } from "@modules/music-player/components/QrCodeCard";
import type { SharedPlayer } from "@modules/music-player/useSharedPlayer";
import { SpotifyNowPlaying } from "./SpotifyNowPlaying";

export function ScreenMusicCard({
  locale,
  player,
}: {
  locale: SupportedLocale;
  player: SharedPlayer;
}) {
  const t = (key: string) => defaultLocalizer.t(locale, key);
  const jam = player.state?.jam ?? null;
  const track = player.state?.isPlaying
    ? player.tracks.find((item) => item.id === player.state?.trackId)
    : undefined;

  const spotify = player.screen?.nowPlaying ?? null;

  return (
    <section className="party-card screen-music">
      <h2 className="party-h2">{t("screen.musicTitle")}</h2>
      {spotify ? (
        <SpotifyNowPlaying
          locale={locale}
          track={spotify}
          lyrics={player.screen?.state.lyrics ?? false}
        />
      ) : null}
      <p role="status" hidden={Boolean(spotify)}>
        <strong>{track?.title ?? t("screen.musicNone")}</strong>
        {track ? (
          <>
            <br />
            <span className="party-muted">{track.artist}</span>
          </>
        ) : null}
      </p>
      {jam ? (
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
