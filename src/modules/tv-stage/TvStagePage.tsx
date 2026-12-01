import { useEffect, useState, type FormEvent } from "react";
import type {
  DanmuMessage,
  LocalizedTextMap,
  PolaroidPhotoItem,
  SpotifyQueueItem,
  SupportedLocale,
} from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { QrCodeCard } from "@modules/music-player/components/QrCodeCard";

interface TvStagePageProps {
  locale: SupportedLocale;
  photos: PolaroidPhotoItem[];
  danmuList: DanmuMessage[];
  onSendDanmu: (text: string) => void;
  spotifyQrUrl: string;
  spotifyCodeUrl?: string | null | undefined;
  spotifyQrLabel?: string | undefined;
  spotifyQueue: SpotifyQueueItem[];
  onOpenSpotifyJukebox?: (() => void) | undefined;
}

const SPOTLIGHT_CUE: LocalizedTextMap = {
  en: "AI Host: Welcome to the Birthday Stage! Snap a Polaroid or join the active party game!",
  "zh-CN": "AI 主持：欢迎来到生日客厅大屏！随时贴上拍立得或加入正在进行的游戏！",
  de: "KI-Moderator: Willkommen auf der Geburtstags-Bühne! Macht Polaroids oder spielt mit!",
  id: "Host AI: Selamat datang di Panggung Pesta! Ayo tempel Polaroid atau ikut bermain!",
};

export function TvStagePage({
  locale,
  photos,
  danmuList,
  onSendDanmu,
  spotifyQrUrl,
  spotifyCodeUrl = null,
  spotifyQrLabel,
  spotifyQueue,
  onOpenSpotifyJukebox,
}: TvStagePageProps) {
  const [slideIdx, setSlideIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [countdownSec, setCountdownSec] = useState(45 * 60 + 18);
  const [danmuText, setDanmuText] = useState("");

  useEffect(() => {
    if (!playing || photos.length === 0) {
      return;
    }
    const id = window.setInterval(() => {
      setSlideIdx((i) => (i + 1) % photos.length);
    }, 4500);
    return () => window.clearInterval(id);
  }, [playing, photos.length]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setCountdownSec((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const currentPhoto = photos[slideIdx % Math.max(1, photos.length)];
  const mins = String(Math.floor(countdownSec / 60)).padStart(2, "0");
  const secs = String(countdownSec % 60).padStart(2, "0");

  const handleSubmitDanmu = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = danmuText.trim();
    if (!trimmed) {
      return;
    }
    onSendDanmu(trimmed);
    setDanmuText("");
  };

  return (
    <div className="party-container">
      <section className="party-card party-card--highlight">
        <h1 className="party-h1">{defaultLocalizer.t(locale, "tv.title")}</h1>
        <p className="party-muted">{defaultLocalizer.t(locale, "tv.subtitle")}</p>
        <div className="party-banner" role="status">
          <strong>
            {defaultLocalizer.t(locale, "games.narratorCue", {
              message: defaultLocalizer.pick(SPOTLIGHT_CUE, locale),
            })}
          </strong>
        </div>
      </section>

      <div className="tv-stage-grid">
        <section className="party-card">
          <div className="party-row" style={{ justifyContent: "space-between" }}>
            <h2 className="party-h2">{defaultLocalizer.t(locale, "tv.slideshowTitle")}</h2>
            <div className="party-row">
              <button
                type="button"
                className="party-btn"
                onClick={() => setPlaying((p) => !p)}
              >
                {defaultLocalizer.t(locale, "tv.playPause")}
              </button>
              <button
                type="button"
                className="party-btn party-btn--accent"
                onClick={() => setSlideIdx((i) => (i + 1) % Math.max(1, photos.length))}
              >
                {defaultLocalizer.t(locale, "tv.nextPhoto")}
              </button>
            </div>
          </div>

          {currentPhoto ? (
            <div className="tv-polaroid-spotlight">
              <div className="tv-spotlight-frame">
                <img
                  src={currentPhoto.imageUrl}
                  alt={defaultLocalizer.pick(currentPhoto.caption, locale)}
                  className="tv-spotlight-img"
                />
              </div>
              <div>
                <h3 className="party-h2">
                  {defaultLocalizer.pick(currentPhoto.caption, locale)}
                </h3>
                <p className="party-muted">
                  {currentPhoto.authorName} · {currentPhoto.takenAtLabel}
                </p>
                <p className="party-banner">
                  {defaultLocalizer.pick(currentPhoto.wishTranslations, locale)}
                </p>
              </div>
            </div>
          ) : null}
        </section>

        <section className="party-card">
          <div className="party-row" style={{ justifyContent: "space-between" }}>
            <h2 className="party-h2">{defaultLocalizer.t(locale, "tv.countdownTitle")}</h2>
            <div className="party-row">
              <button
                type="button"
                className="party-chip"
                onClick={() => setCountdownSec(0)}
              >
                🎂 {defaultLocalizer.t(locale, "tv.celebrateNow")}
              </button>
              <button
                type="button"
                className="party-chip"
                onClick={() => setCountdownSec(45 * 60 + 18)}
              >
                ↻ {defaultLocalizer.t(locale, "tv.resetCountdown")}
              </button>
            </div>
          </div>
          <div className={`tv-countdown-clock party-mono ${countdownSec === 0 ? "party-wake-pulse" : ""}`}>
            {countdownSec === 0
              ? `🎂 ${defaultLocalizer.t(locale, "tv.cakeTimeBanner")}`
              : `00:${mins}:${secs}`}
          </div>

          <h3 className="party-label">{defaultLocalizer.t(locale, "tv.danmuTitle")}</h3>
          <ul className="party-list">
            {danmuList.slice(0, 6).map((item) => (
              <li key={item.id} className="party-list__item">
                <span>
                  <strong>{item.author}</strong>: {item.text}
                </span>
                <span className="party-badge">{item.locale}</span>
              </li>
            ))}
          </ul>

          <form className="party-row" onSubmit={handleSubmitDanmu}>
            <input
              type="text"
              className="party-input"
              style={{ flex: "1 1 200px" }}
              placeholder={defaultLocalizer.t(locale, "tv.danmuPlaceholder")}
              value={danmuText}
              onChange={(e) => setDanmuText(e.target.value)}
            />
            <button type="submit" className="party-btn party-btn--primary">
              {defaultLocalizer.t(locale, "tv.sendDanmu")}
            </button>
          </form>
        </section>
      </div>

      <section className="party-card party-card--highlight">
        <div className="party-row" style={{ justifyContent: "space-between" }}>
          <h2 className="party-h2">{defaultLocalizer.t(locale, "spotify.tvSectionTitle")}</h2>
          <span className="party-badge party-badge--spotify">
            {defaultLocalizer.t(locale, "spotify.queueCount", { count: spotifyQueue.length })}
          </span>
        </div>
        <div className="tv-stage-grid">
          <QrCodeCard
            locale={locale}
            url={spotifyQrUrl}
            spotifyCodeUrl={spotifyCodeUrl}
            titleOverride={spotifyQrLabel}
            subtitleOverride={defaultLocalizer.t(locale, "spotify.nativeQrSubtitle")}
            openExternalHref={spotifyQrUrl}
            onOpenDirect={onOpenSpotifyJukebox}
          />
          <div className="party-field">
            <h3 className="party-label">{defaultLocalizer.t(locale, "spotify.upNextTitle")}</h3>
            {spotifyQueue.length === 0 ? (
              <p className="party-muted">{defaultLocalizer.t(locale, "spotify.emptyQueue")}</p>
            ) : (
              <ul className="party-list">
                {spotifyQueue.slice(0, 3).map((track, idx) => (
                  <li key={track.id} className="party-list__item">
                    <span>
                      <strong className="party-mono">#{idx + 1}</strong> {track.title} —{" "}
                      <span className="party-muted">{track.artist}</span>
                    </span>
                    <span className="party-badge party-badge--spotify">
                      ▲ {track.voterIds.length}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
