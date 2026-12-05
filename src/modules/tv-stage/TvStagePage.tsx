import { useEffect, useRef, useState } from "react";
import type { SupportedLocale, UserProfile } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import type { RoomBus } from "@app/useLiveRoom";
import { QrCodeCard } from "@modules/music-player/components/QrCodeCard";
import type { SharedPlayer } from "@modules/music-player/useSharedPlayer";
import { TriviaBoard } from "@modules/party-games/components/CasualBoards";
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
import { GAME_TITLE_KEYS } from "@modules/party-games/domain/gameText";
import { useGameSession } from "@modules/party-games/useGameSession";
import type { PhotoWall } from "@modules/photo-wall/usePhotoWall";
import { TvPresentation } from "./TvPresentation";
import { useNarrator } from "./useNarrator";
import { ScreenRemote } from "./ScreenRemote";
import { useSlideshow } from "./useSlideshow";
import { MusicNowPlaying } from "./MusicNowPlaying";
import { ScreenMusicCard } from "./ScreenMusicCard";
import { useScreenWatch } from "./useScreenWatch";
import { PartyIcon } from "@core/ui/icons";
import { PageHeader } from "@core/ui/PageHeader";

interface TvStagePageProps {
  locale: SupportedLocale;
  user: UserProfile;
  roomCode: string;
  bus: RoomBus;
  wall: PhotoWall;
  player: SharedPlayer;
  onOpenJam: () => void;
  /** Guests in the room right now, for the cake-cutting show. */
  present: number;
}

export function TvStagePage({
  locale,
  user,
  roomCode,
  bus,
  wall,
  player,
  onOpenJam,
  present,
}: TvStagePageProps) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const isHost = user.role === "host";
  const [playing, setPlaying] = useState(true);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [presenting, setPresenting] = useState(false);
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);

  const { danmu } = wall;
  useScreenWatch();
  const slides = useSlideshow(wall, playing);
  const currentPhoto = slides.current;
  const nextSlide = slides.next;
  // The shared screen always shows the audience view, whoever is signed in on it.
  const { data } = useGameSession(roomCode, bus, { audience: true, gameId: selectedGameId });
  const boardGames = data?.games ?? [];
  const game =
    (selectedGameId ? boardGames.find((g) => g.gameId === selectedGameId) : undefined) ??
    data?.game ??
    null;
  const effect = useGameEffects(game, window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const narrator = useNarrator(roomCode, game, locale);
  const cake = useCakeTime(bus);
  const remaining = useCountdown(cake.cakeTimeUtc);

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
          photo={currentPhoto}
          flying={slides.flying}
          remaining={remaining}
          present={present}
          danmu={danmu}
          music={<ScreenMusicCard locale={locale} player={player} compact />}
          jam={player.state?.jam ?? null}
          song={player.screen?.nowPlaying ?? null}
          songRequests={player.screen?.requestsOpen ?? false}
          exit={
            <button type="button" className="party-btn" onClick={stopPresenting}>
              {t("tv.exitPresent")}
            </button>
          }
        />
      ) : null}

      <PageHeader
        title={t("tv.title")}
        subtitle={t("tv.subtitle")}
        actions={
          <>
            <button type="button" className="party-btn party-btn--primary" onClick={startPresenting}>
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
          </>
        }
      >
        {wall.error ? (
          <p className="party-banner party-banner--error" role="alert">
            {errorText(locale, wall.error)}
          </p>
        ) : null}
      </PageHeader>

      {isHost && player.screen ? (
        <ScreenRemote
          locale={locale}
          screen={player.screen}
          danmu={danmu}
          onRemoveDanmu={(id) => void wall.removeDanmu(id)}
        />
      ) : null}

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
      {play?.kind === "trivia" ? <TriviaBoard locale={locale} busy={false} play={play} /> : null}

      <div className="tv-stage-grid">
        <section className="party-card tv-stage-card">
          <div className="party-row party-row--between">
            <h2 className="party-h2">{t("tv.slideshowTitle")}</h2>
            <div className="party-row">
              <button
                type="button"
                className="party-chip"
                aria-pressed={playing}
                onClick={() => setPlaying((p) => !p)}
              >
                {t("tv.playPause")}
              </button>
              <button type="button" className="party-chip" onClick={nextSlide}>
                {t("tv.nextPhoto")}
              </button>
            </div>
          </div>
          {isHost ? <p className="party-muted party-caption">{t("tv.previewHint")}</p> : null}

          {currentPhoto ? (
            <div
              key={currentPhoto.id}
              className={`tv-polaroid-spotlight ${
                slides.flying ? "tv-polaroid-spotlight--fly-in" : ""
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
            // The host's editor below already says that nothing is set.
            isHost ? null : <p className="party-banner">{t("tv.countdownUnset")}</p>
          ) : remaining === 0 ? (
            <div className="tv-countdown-clock party-mono party-wake-pulse" role="status">
              <PartyIcon name="cake" size={32} /> {t("tv.cakeTimeBanner")}
            </div>
          ) : (
            <FlipCountdown locale={locale} seconds={remaining} label={t("tv.countdownTitle")} />
          )}
          {isHost ? <CakeTimeEditor locale={locale} cake={cake} /> : null}
        </section>
      </div>

      <div className="tv-join-grid">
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
          <div className="tv-music">
            <MusicNowPlaying
              locale={locale}
              player={player}
              fallback={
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
              }
            />
            <div className="tv-music__extras">
              <div className="party-field">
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
          </div>
        </section>
      </div>
    </div>
    </SharedScreen.Provider>
  );
}
