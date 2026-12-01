import { useEffect, useRef, useState } from "react";
import { slotFor, type GameKind, type GameView } from "@domain/gameViews";
import type { SupportedLocale, UserProfile } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import type { RoomBus } from "@app/useLiveRoom";
import type { WakeCue } from "@app/useWakeCue";
import {
  GAME_BACKGROUNDS,
  resolveBackdropForState,
  resolveBgmForState,
} from "@modules/party-games/domain/gameAssets";
import { GAME_DESC_KEYS, GAME_TITLE_KEYS } from "@modules/party-games/domain/gameText";
import { GameAudioBar } from "./components/GameAudioBar";
import { MatchPanel } from "./components/MatchPanel";
import { useGameAudio } from "./components/useGameAudio";
import { HowToPlayDialog } from "./tutorial/HowToPlayDialog";
import { hasSeenTutorial, markTutorialSeen } from "./tutorial/tutorialScripts";
import { useGameSession } from "./useGameSession";

interface PartyGamesPageProps {
  locale: SupportedLocale;
  user: UserProfile;
  roomCode: string;
  bus: RoomBus;
  onlineIds: string[];
  wake: WakeCue;
  externalMusicPlaying: boolean;
  onLocaleChange: (locale: SupportedLocale) => void;
}

export function PartyGamesPage({
  locale,
  user,
  roomCode,
  bus,
  onlineIds,
  wake,
  externalMusicPlaying,
  onLocaleChange,
}: PartyGamesPageProps) {
  const [godView, setGodView] = useState(false);
  const session = useGameSession(roomCode, bus, { godView });
  const [tutorial, setTutorial] = useState<GameKind | null>(null);
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);

  const envelope = session.data;
  const game = envelope?.game ?? null;
  const side = envelope?.side ?? null;
  const activePhase =
    game?.play?.kind === "werewolf" || game?.play?.kind === "undercover"
      ? game.play.phase
      : undefined;
  const phase =
    game?.play && "phase" in game.play ? game.play.phase : (game?.stage ?? null);
  const trackId = resolveBgmForState(game?.kind ?? null, activePhase);
  const audio = useGameAudio(trackId, game?.kind ?? null, phase, externalMusicPlaying);
  const missionStateRef = useRef<{ submitted: number; completed: number } | null>(null);
  useEffect(() => {
    const play = side?.play;
    if (play?.kind !== "missions") {
      missionStateRef.current = null;
      return;
    }
    const submitted = Object.values(play.progress).reduce((sum, item) => sum + item.submitted, 0);
    const completed = play.completedIds.length;
    const previous = missionStateRef.current;
    if (previous && submitted > previous.submitted) audio.playSfx("mission_join");
    if (previous && completed > previous.completed) audio.playSfx("mission_complete");
    missionStateRef.current = { submitted, completed };
  }, [side?.play, audio]);

  // First visit to a game's waiting room: explain it before anything starts.
  const lobbyKind =
    [game, side].find((m) => m?.stage === "lobby" && !hasSeenTutorial(user.id, m.kind))?.kind ??
    null;
  useEffect(() => {
    if (lobbyKind) setTutorial(lobbyKind);
  }, [lobbyKind]);

  const closeTutorial = () => {
    if (tutorial) markTutorialSeen(user.id, tutorial);
    setTutorial(null);
  };

  const howToButton = (kind: GameKind) => (
    <button type="button" className="party-btn party-btn--accent" onClick={() => setTutorial(kind)}>
      {t("tutorial.openBtn")}
    </button>
  );

  const limitsOf = (kind: GameKind) => envelope?.catalog.find((c) => c.kind === kind)?.limits;

  const errorBanner = session.error ? (
    <div className="party-banner party-banner--error party-row" role="alert">
      <span>{errorText(locale, session.error)}</span>
      <button
        type="button"
        className="party-chip"
        onClick={() => {
          session.dismissError();
          session.refresh();
        }}
      >
        {t("common.retry")}
      </button>
    </div>
  ) : null;

  if (!envelope) {
    return (
      <div className="party-container">
        <section className="party-card" aria-busy={!session.error}>
          <h1 className="party-h1">{t("games.title")}</h1>
          {errorBanner ?? <p role="status">{t("common.loading")}</p>}
        </section>
      </div>
    );
  }

  const occupied = (kind: GameKind) => {
    const current = slotFor(kind) === "side" ? side : game;
    return current !== null && current.stage !== "finished";
  };

  const panel = (match: GameView) => (
    <MatchPanel
      // A new match starts with fresh selections and dialogs.
      key={match.gameId}
      locale={locale}
      userId={user.id}
      game={match}
      session={session}
      canControl={envelope.canControl}
      onlineIds={onlineIds}
      wake={wake}
      onPeek={() => audio.playSfx("card_flip")}
      tools={
        <>
          {howToButton(match.kind)}
          {envelope.canUseGodView && match.stage === "playing" && slotFor(match.kind) === "main" ? (
            <button
              type="button"
              className={`party-chip ${godView ? "party-chip--active" : ""}`}
              aria-pressed={godView}
              onClick={() => setGodView((g) => !g)}
            >
              {t(godView ? "games.godViewOn" : "games.godViewOff")}
            </button>
          ) : null}
        </>
      }
    />
  );

  const catalogCards = (
    <div className="party-grid">
      {envelope.catalog.map(({ kind, limits }) => (
        <section key={kind} className="party-card game-lobby-card" data-game={kind}>
          <img
            src={
              GAME_BACKGROUNDS[
                resolveBackdropForState(kind, kind === "werewolf" ? "night_wolf" : undefined)
              ]
            }
            alt=""
            className="game-lobby-card__art"
          />
          <div className="game-lobby-card__body">
            <h2 className="party-h2">{t(GAME_TITLE_KEYS[kind])}</h2>
            <p className="party-muted">{t(GAME_DESC_KEYS[kind])}</p>
            <span className="party-badge">{t("games.playersNeeded", { ...limits })}</span>
            <div className="party-row">
              {howToButton(kind)}
              {envelope.canControl && !occupied(kind) ? (
                <button
                  type="button"
                  className="party-btn party-btn--primary"
                  disabled={session.busy}
                  onClick={() => session.openLobby(kind)}
                >
                  {t("games.openLobbyBtn")}
                </button>
              ) : null}
            </div>
          </div>
        </section>
      ))}
    </div>
  );

  // The next board game can be prepared as soon as this one is over.
  const showCatalog = !game || (game.stage === "finished" && envelope.canControl);

  return (
    <div className="party-container">
      <section
        className={`party-card party-card--highlight ${game || side ? "games-intro--compact" : ""}`}
      >
        <h1 className="party-h1">{t("games.title")}</h1>
        {!game ? (
          <p className="party-muted">
            {t(envelope.canControl ? "games.pickGame" : "games.waitHostOpen")}
          </p>
        ) : null}
        {/* Missions can start while a board game is running. */}
        {game && !side && envelope.canControl && !showCatalog ? (
          <div className="party-row">
            <button
              type="button"
              className="party-btn"
              disabled={session.busy}
              onClick={() => session.openLobby("missions")}
            >
              {t("games.openMissionsBtn")}
            </button>
          </div>
        ) : null}
        {errorBanner}
      </section>

      {game ? panel(game) : null}
      {side ? panel(side) : null}

      {/* Below the matches, so the action panel stays near the top of a phone screen. */}
      <GameAudioBar locale={locale} trackId={trackId} audio={audio} />

      {showCatalog ? catalogCards : null}

      {tutorial ? (
        <HowToPlayDialog
          locale={locale}
          kind={tutorial}
          limits={limitsOf(tutorial)}
          onLocaleChange={onLocaleChange}
          onClose={closeTutorial}
        />
      ) : null}
    </div>
  );
}
