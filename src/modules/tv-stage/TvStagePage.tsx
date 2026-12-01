import { useEffect, useRef, useState, type FormEvent } from "react";
import type { SupportedLocale, UserProfile } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import type { ApiErrorBody } from "@app/apiClient";
import type { RoomBus } from "@app/useLiveRoom";
import { QrCodeCard } from "@modules/music-player/components/QrCodeCard";
import type { SharedPlayer } from "@modules/music-player/useSharedPlayer";
import { MissionsBoard, TriviaBoard } from "@modules/party-games/components/CasualBoards";
import { GameStage } from "@modules/party-games/components/GameStage";
import { formatClock, useCountdown } from "@modules/party-games/components/useCountdown";
import { UndercoverBoard } from "@modules/party-games/components/UndercoverBoard";
import { WerewolfBoard } from "@modules/party-games/components/WerewolfBoard";
import { GAME_TITLE_KEYS, narrationFor } from "@modules/party-games/domain/gameText";
import { useGameSession } from "@modules/party-games/useGameSession";
import type { PhotoWall } from "@modules/photo-wall/usePhotoWall";
import { useCakeCountdown } from "./useCakeCountdown";
import { useNarrator } from "./useNarrator";

interface TvStagePageProps {
  locale: SupportedLocale;
  user: UserProfile;
  roomCode: string;
  bus: RoomBus;
  wall: PhotoWall;
  player: SharedPlayer;
  onOpenJam: () => void;
}

const SLIDE_MS = 4500;

export function TvStagePage({
  locale,
  user,
  roomCode,
  bus,
  wall,
  player,
  onOpenJam,
}: TvStagePageProps) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const isHost = user.role === "host";
  const [slideId, setSlideId] = useState<string | null>(null);
  const [flyingId, setFlyingId] = useState<string | null>(null);
  const [playing, setPlaying] = useState(true);
  const [danmuText, setDanmuText] = useState("");
  const [cakeInput, setCakeInput] = useState("");
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const knownPhotosRef = useRef<Set<string> | null>(null);

  const { photos, danmu } = wall;
  // The shared screen always shows the audience view, whoever is signed in on it.
  const { data } = useGameSession(roomCode, bus, { audience: true });
  const game = data?.game ?? null;
  const narration = game ? narrationFor(game) : null;
  const narrationText = narration ? t(narration.key, narration.params) : null;
  const narrator = useNarrator(narrationText, locale);
  const cake = useCakeCountdown(roomCode, bus);
  const remaining = useCountdown(cake.countdown?.cakeTimeUtc ?? null);

  // A freshly posted Polaroid flies onto the stage immediately.
  useEffect(() => {
    if (wall.loading) {
      knownPhotosRef.current = null;
      return;
    }
    const known = knownPhotosRef.current;
    if (known) {
      const fresh = photos.find((p) => !known.has(p.id));
      if (fresh) {
        setSlideId(fresh.id);
        setFlyingId(fresh.id);
      }
    }
    knownPhotosRef.current = new Set(photos.map((p) => p.id));
  }, [photos, wall.loading]);

  const slideIndex = Math.max(
    0,
    photos.findIndex((p) => p.id === slideId)
  );
  const currentPhoto = photos[slideIndex];
  const nextSlide = () => {
    setFlyingId(null);
    setSlideId(photos[(slideIndex + 1) % Math.max(1, photos.length)]?.id ?? null);
  };
  const nextSlideRef = useRef(nextSlide);
  nextSlideRef.current = nextSlide;

  useEffect(() => {
    if (!playing || photos.length < 2) return;
    const id = window.setTimeout(() => nextSlideRef.current(), SLIDE_MS);
    return () => window.clearTimeout(id);
  }, [playing, photos.length, slideId]);

  const run = (outcome: Promise<ApiErrorBody | null>) => void outcome.then(setError);

  const handleSubmitDanmu = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = danmuText.trim();
    if (!trimmed) return;
    void wall.sendDanmu(trimmed, locale).then((failure) => {
      setError(failure);
      if (!failure) setDanmuText("");
    });
  };

  const jam = player.state?.jam ?? null;
  const trackIndex = player.tracks.findIndex((track) => track.id === player.state?.trackId);
  const nowPlaying = player.tracks[trackIndex] ?? null;
  const upNext = [1, 2, 3]
    .filter((step) => step < player.tracks.length)
    .map((step) => player.tracks[(Math.max(0, trackIndex) + step) % player.tracks.length]!);
  const play = game?.play ?? null;
  const board = { locale, userId: "", busy: false };

  return (
    <div className="party-container tv-stage">
      <section className="party-card party-card--highlight">
        <div className="party-row party-row--between">
          <h1 className="party-h1">{t("tv.title")}</h1>
          <button
            type="button"
            className={`party-chip ${narrator.enabled ? "party-chip--active" : ""}`}
            aria-pressed={narrator.enabled}
            onClick={narrator.toggle}
          >
            {t(narrator.enabled ? "tv.narratorOn" : "tv.narratorOff")}
          </button>
        </div>
        <p className="party-muted">{t("tv.subtitle")}</p>
        {error ? (
          <p className="party-banner party-banner--error" role="alert">
            {errorText(locale, error)}
          </p>
        ) : null}
      </section>

      {game && play ? <GameStage locale={locale} game={game} /> : null}
      {game && !play ? (
        <section className="party-card party-card--highlight">
          <h2 className="party-h2">
            {t("tv.lobbyOpen", { game: t(GAME_TITLE_KEYS[game.kind]) })}
          </h2>
          <p className="party-banner" role="status">
            {t("games.playerRange", { count: game.seats.length, ...game.limits })}
          </p>
          <p>{game.seats.map((s) => s.name).join(" · ")}</p>
        </section>
      ) : null}
      {play?.kind === "werewolf" ? <WerewolfBoard {...board} play={play} /> : null}
      {play?.kind === "undercover" ? <UndercoverBoard {...board} play={play} /> : null}
      {play?.kind === "missions" ? (
        <MissionsBoard locale={locale} busy={false} play={play} />
      ) : null}
      {play?.kind === "trivia" ? <TriviaBoard locale={locale} busy={false} play={play} /> : null}

      <div className="tv-stage-grid">
        <section className="party-card">
          <div className="party-row party-row--between">
            <h2 className="party-h2">{t("tv.slideshowTitle")}</h2>
            <div className="party-row">
              <button
                type="button"
                className="party-btn"
                aria-pressed={playing}
                onClick={() => setPlaying((p) => !p)}
              >
                {t("tv.playPause")}
              </button>
              <button type="button" className="party-btn party-btn--accent" onClick={nextSlide}>
                {t("tv.nextPhoto")}
              </button>
            </div>
          </div>

          {currentPhoto ? (
            <div
              key={currentPhoto.id}
              className={`tv-polaroid-spotlight ${
                flyingId === currentPhoto.id ? "tv-polaroid-spotlight--fly-in" : ""
              }`}
            >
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
                  {currentPhoto.wishTranslations[locale] ?? currentPhoto.wishOriginal}
                </p>
              </div>
            </div>
          ) : (
            <p className="party-muted">{t("photoWall.empty")}</p>
          )}
        </section>

        <section className="party-card">
          <h2 className="party-h2">{t("tv.countdownTitle")}</h2>
          <div
            className={`tv-countdown-clock party-mono ${remaining === 0 ? "party-wake-pulse" : ""}`}
            role="timer"
          >
            {remaining === null
              ? t("tv.countdownUnset")
              : remaining === 0
                ? `🎂 ${t("tv.cakeTimeBanner")}`
                : formatClock(remaining)}
          </div>
          {isHost ? (
            <form
              className="party-row"
              onSubmit={(e) => {
                e.preventDefault();
                if (cakeInput) run(cake.set(new Date(cakeInput).toISOString()));
              }}
            >
              <input
                type="datetime-local"
                className="party-input tv-cake-input"
                aria-label={t("tv.setCountdown")}
                value={cakeInput}
                onChange={(e) => setCakeInput(e.target.value)}
              />
              <button type="submit" className="party-chip" disabled={!cakeInput}>
                {t("tv.setCountdown")}
              </button>
              <button
                type="button"
                className="party-chip"
                onClick={() => run(cake.set(new Date().toISOString()))}
              >
                🎂 {t("tv.celebrateNow")}
              </button>
              <button type="button" className="party-chip" onClick={() => run(cake.set(null))}>
                ↻ {t("tv.resetCountdown")}
              </button>
            </form>
          ) : null}

          <h3 className="party-label">{t("tv.danmuTitle")}</h3>
          <ul className="party-list" aria-live="polite">
            {danmu.slice(0, 6).map((item) => (
              <li key={item.id} className="party-list__item">
                <span>
                  <strong>{item.author}</strong>: {item.text}
                </span>
                <span className="party-row">
                  <span className="party-badge">{item.locale}</span>
                  {isHost ? (
                    <button
                      type="button"
                      className="party-chip"
                      aria-label={t("tv.deleteDanmu", { author: item.author })}
                      onClick={() => run(wall.removeDanmu(item.id))}
                    >
                      ✕
                    </button>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>

          <form className="party-row" onSubmit={handleSubmitDanmu}>
            <input
              type="text"
              className="party-input"
              style={{ flex: "1 1 200px" }}
              maxLength={200}
              aria-label={t("tv.danmuPlaceholder")}
              placeholder={t("tv.danmuPlaceholder")}
              value={danmuText}
              onChange={(e) => setDanmuText(e.target.value)}
            />
            <button type="submit" className="party-btn party-btn--primary">
              {t("tv.sendDanmu")}
            </button>
          </form>
        </section>
      </div>

      <section className="party-card">
        <QrCodeCard
          locale={locale}
          url={`${window.location.origin}/join/${roomCode}`}
          title={t("lobby.joinQrTitle")}
          subtitle={t("lobby.joinQrSubtitle", { code: roomCode })}
          openLabel={t("lobby.openJoinLink")}
        />
      </section>

      <section className="party-card party-card--highlight">
        <div className="party-row party-row--between">
          <h2 className="party-h2">{t("player.tvSectionTitle")}</h2>
          <button type="button" className="party-chip party-chip--spotify" onClick={onOpenJam}>
            {t("spotify.dockBtn")}
          </button>
        </div>
        <div className="tv-stage-grid">
          <div className="party-field">
            <p className="party-banner" role="status">
              <strong>{nowPlaying?.title ?? "—"}</strong>
              <br />
              <span className="party-muted">
                {player.state?.speaker
                  ? t(player.state.isPlaying ? "player.playingOn" : "player.pausedOn", {
                      name: player.state.speaker.name,
                    })
                  : t("player.outputNone")}
              </span>
            </p>
            <h3 className="party-label">{t("player.upNext")}</h3>
            <ul className="party-list">
              {upNext.map((track) => (
                <li key={track.id} className="party-list__item">
                  <strong>{track.title}</strong>
                  <span className="party-muted">{track.artist}</span>
                </li>
              ))}
            </ul>
          </div>
          {jam ? (
            <QrCodeCard
              locale={locale}
              url={jam.url}
              title={jam.label || t("spotify.jamActiveTitle")}
              subtitle={t("spotify.jamSubtitle")}
            />
          ) : (
            <p className="party-banner">{t("spotify.noJam")}</p>
          )}
        </div>
      </section>
    </div>
  );
}
