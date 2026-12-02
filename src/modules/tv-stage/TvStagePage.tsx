import { useEffect, useRef, useState } from "react";
import type { SupportedLocale, UserProfile } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import type { RoomBus } from "@app/useLiveRoom";
import { QrCodeCard } from "@modules/music-player/components/QrCodeCard";
import type { SharedPlayer } from "@modules/music-player/useSharedPlayer";
import { MissionsBoard, TriviaBoard } from "@modules/party-games/components/CasualBoards";
import { CoDrawBoard } from "@modules/party-games/components/CoDrawBoard";
import { DrawChainBoard } from "@modules/party-games/components/DrawChainBoard";
import { DrawGuessBoard } from "@modules/party-games/components/DrawGuessBoard";
import { GameEffectLayer } from "@modules/party-games/components/GameEffectLayer";
import { GameStage } from "@modules/party-games/components/GameStage";
import { PartySfxToggle } from "@modules/party-games/components/PartySfxToggle";
import { SharedScreen } from "@modules/party-games/components/useSfx";
import { useGameEffects } from "@modules/party-games/components/useGameEffects";
import { FlipCountdown } from "@core/ui/FlipCountdown";
import { useCountdown } from "@core/ui/useCountdown";
import { CakeTimeEditor } from "@modules/countdown/CakeTimeEditor";
import { useCakeTime } from "@modules/countdown/useCakeTime";
import { UndercoverBoard } from "@modules/party-games/components/UndercoverBoard";
import { WerewolfBoard } from "@modules/party-games/components/WerewolfBoard";
import { GAME_TITLE_KEYS, narrationFor } from "@modules/party-games/domain/gameText";
import { useGameSession } from "@modules/party-games/useGameSession";
import type { PhotoWall } from "@modules/photo-wall/usePhotoWall";
import { TvPresentation } from "./TvPresentation";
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
  const knownPhotosRef = useRef<Set<string> | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [presenting, setPresenting] = useState(false);
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);

  const { photos, danmu } = wall;
  // The shared screen always shows the audience view, whoever is signed in on it.
  const { data } = useGameSession(roomCode, bus, { audience: true, gameId: selectedGameId });
  const boardGames = (data?.games ?? []).filter((g) => g.kind !== "missions");
  const game =
    (selectedGameId ? boardGames.find((g) => g.gameId === selectedGameId) : undefined) ??
    data?.game ??
    null;
  const side = data?.side ?? null;
  const effect = useGameEffects(game, window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const narration = game ? narrationFor(game) : null;
  const narrationText = narration ? t(narration.key, narration.params) : null;
  const narrator = useNarrator(narrationText, locale);
  const cake = useCakeTime(bus);
  const remaining = useCountdown(cake.cakeTimeUtc);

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

  // Presenting uses the browser's fullscreen where it exists and a fixed layer elsewhere (iOS).
  const stopPresenting = () => {
    setPresenting(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  };
  const startPresenting = () => {
    setPresenting(true);
    void stageRef.current?.requestFullscreen?.().catch(() => {});
  };
  useEffect(() => {
    if (!presenting) return;
    const onChange = () => {
      if (!document.fullscreenElement) setPresenting(false);
    };
    const onKey = (evt: KeyboardEvent) => {
      if (evt.key === "Escape") stopPresenting();
    };
    document.addEventListener("fullscreenchange", onChange);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      window.removeEventListener("keydown", onKey);
    };
  }, [presenting]);

  const jam = player.state?.jam ?? null;
  const trackIndex = player.tracks.findIndex((track) => track.id === player.state?.trackId);
  const nowPlaying = player.tracks[trackIndex] ?? null;
  const upNext = [1, 2, 3]
    .filter((step) => step < player.tracks.length)
    .map((step) => player.tracks[(Math.max(0, trackIndex) + step) % player.tracks.length]!);
  const play = game?.play ?? null;
  const board = { locale, userId: "", busy: false };

  return (
    <SharedScreen.Provider value={true}>
    <div
      ref={stageRef}
      className={`party-container tv-stage ${presenting ? "tv-stage--presenting" : ""}`}
    >
      <GameEffectLayer locale={locale} effect={effect} />
      {presenting ? (
        <TvPresentation
          locale={locale}
          roomCode={roomCode}
          bus={bus}
          game={game}
          side={side}
          photo={currentPhoto ?? null}
          flying={flyingId === currentPhoto?.id}
          remaining={remaining}
          danmu={danmu}
          exit={
            <button type="button" className="party-btn" onClick={stopPresenting}>
              {t("tv.exitPresent")}
            </button>
          }
        />
      ) : null}

      <section className="party-card party-card--highlight">
        <div className="party-row party-row--between tv-stage-header">
          <div className="tv-stage-header__title">
            <h1 className="party-h1">{t("tv.title")}</h1>
            <p className="party-muted">{t("tv.subtitle")}</p>
          </div>
          <div className="party-row tv-stage-header__actions">
            <button type="button" className="party-btn party-btn--accent" onClick={startPresenting}>
              {t("tv.present")}
            </button>
            <button
              type="button"
              className={`party-chip ${narrator.enabled ? "party-chip--active" : ""}`}
              aria-pressed={narrator.enabled}
              onClick={narrator.toggle}
            >
              {t(narrator.enabled ? "tv.narratorOn" : "tv.narratorOff")}
            </button>
            <PartySfxToggle locale={locale} device="tv" />
          </div>
        </div>
        {wall.error ? (
          <p className="party-banner party-banner--error" role="alert">
            {errorText(locale, wall.error)}
          </p>
        ) : null}
      </section>

      {boardGames.length > 1 ? (
        <section className="party-card">
          <div className="party-row">
            {boardGames.map((g) => (
              <button
                key={g.gameId}
                type="button"
                className={`party-chip ${game?.gameId === g.gameId ? "party-chip--active" : ""}`}
                aria-pressed={game?.gameId === g.gameId}
                onClick={() => setSelectedGameId(g.gameId)}
              >
                {t(GAME_TITLE_KEYS[g.kind])} ({g.seats.length})
              </button>
            ))}
          </div>
        </section>
      ) : null}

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
      {!presenting && play?.kind === "draw_guess" && game ? (
        <DrawGuessBoard
          locale={locale}
          roomCode={roomCode}
          gameId={game.gameId}
          bus={bus}
          play={play}
          busy={false}
        />
      ) : null}
      {!presenting && play?.kind === "draw_chain" && game ? (
        <DrawChainBoard
          locale={locale}
          roomCode={roomCode}
          gameId={game.gameId}
          play={play}
          busy={false}
        />
      ) : null}
      {play?.kind === "co_draw" && game ? (
        <CoDrawBoard
          locale={locale}
          userId=""
          roomCode={roomCode}
          gameId={game.gameId}
          bus={bus}
          play={play}
        />
      ) : null}
      {side?.play?.kind === "missions" ? (
        <MissionsBoard locale={locale} busy={false} play={side.play} />
      ) : null}
      {play?.kind === "trivia" ? <TriviaBoard locale={locale} busy={false} play={play} /> : null}

      <div className="tv-stage-grid">
        <section className="party-card tv-stage-card">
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
            <div className="tv-spotlight-empty">
              <p className="party-muted">{t("photoWall.empty")}</p>
            </div>
          )}
        </section>

        <section className="party-card tv-stage-card">
          <h2 className="party-h2">{t("tv.countdownTitle")}</h2>
          {remaining === null ? (
            <p className="party-banner">{t("tv.countdownUnset")}</p>
          ) : remaining === 0 ? (
            <div className="tv-countdown-clock party-mono party-wake-pulse" role="status">
              🎂 {t("tv.cakeTimeBanner")}
            </div>
          ) : (
            <FlipCountdown locale={locale} seconds={remaining} label={t("tv.countdownTitle")} />
          )}
          {isHost ? <CakeTimeEditor locale={locale} cake={cake} /> : null}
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
    </SharedScreen.Provider>
  );
}
