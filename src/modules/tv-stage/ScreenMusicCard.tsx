/** What the party is listening to: the in-app player's track and the Spotify Jam invite. */
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { QrCodeCard } from "@modules/music-player/components/QrCodeCard";
import type { SharedPlayer } from "@modules/music-player/useSharedPlayer";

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
        <div className="screen-music__spotify">
          {spotify.imageUrl ? <img src={spotify.imageUrl} alt={spotify.album} /> : null}
          <p role="status">
            <strong>{spotify.title}</strong>
            <br />
            <span className="party-muted">{spotify.artists}</span>
          </p>
          <progress
            aria-label={t("screen.musicTitle")}
            max={spotify.durationMs}
            value={spotify.progressMs}
          />
          {spotify.url ? (
            <a className="party-caption" href={spotify.url} target="_blank" rel="noreferrer">
              Spotify
            </a>
          ) : (
            <span className="party-caption">Spotify</span>
          )}
        </div>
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
