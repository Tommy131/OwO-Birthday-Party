/**
 * The codes of the big screen share one place and take turns: joining the party, adding a song,
 * and the Spotify Jam while there is one. All of them are laid out at once, so the place never changes size.
 */
import { useEffect, useState } from "react";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { QrCodeCard } from "@modules/music-player/components/QrCodeCard";
import type { JamBinding } from "@modules/music-player/domain/sharedPlayer";

export const CODE_TURN_MS = 5000;

interface ScreenCodesProps {
  locale: SupportedLocale;
  roomCode: string;
  jam: JamBinding | null;
  songRequests: boolean;
}

export function ScreenCodes({ locale, roomCode, jam, songRequests }: ScreenCodesProps) {
  const t = (key: string, params?: Record<string, string>) =>
    defaultLocalizer.t(locale, key, params);
  const count = 1 + (songRequests ? 1 : 0) + (jam ? 1 : 0);
  const [turn, setTurn] = useState(0);
  const shown = turn % count;

  useEffect(() => {
    if (count < 2) return;
    const timer = window.setInterval(() => setTurn((n) => n + 1), CODE_TURN_MS);
    return () => window.clearInterval(timer);
  }, [count]);

  const slides = [
    <QrCodeCard
      key="join"
      locale={locale}
      compact
      url={`${window.location.origin}/join/${roomCode}`}
      title={t("lobby.joinQrTitle")}
      subtitle={t("lobby.joinQrSubtitle", { code: roomCode })}
      openLabel={t("lobby.openJoinLink")}
    />,
    songRequests ? (
      <QrCodeCard
        key="songs"
        locale={locale}
        compact
        url={`${window.location.origin}/?songs=1`}
        title={t("songs.qrTitle")}
        subtitle={t("songs.qrSubtitle")}
        openLabel={t("lobby.openJoinLink")}
      />
    ) : null,
    jam ? (
      <QrCodeCard
        key="jam"
        locale={locale}
        compact
        url={jam.url}
        title={jam.label || t("spotify.jamActiveTitle")}
        subtitle={t("spotify.jamSubtitle")}
      />
    ) : null,
  ].filter((slide) => slide !== null);

  return (
    <section className="party-card tv-presentation__qr screen-codes">
      <div className="screen-codes__stack">
        {slides.map((slide, index) => (
          <div
            key={index}
            className={`screen-codes__slide ${index === shown ? "screen-codes__slide--on" : ""}`}
            aria-hidden={index !== shown}
          >
            {slide}
          </div>
        ))}
      </div>
      {count > 1 ? (
        <div className="screen-codes__dots" aria-hidden="true">
          {slides.map((_, index) => (
            <span key={index} className={index === shown ? "screen-codes__dot--on" : undefined} />
          ))}
        </div>
      ) : null}
    </section>
  );
}
