import { useEffect, useState } from "react";
import type { GameKind, GameView } from "@domain/gameViews";
import type { SupportedLocale, UserProfile } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import { ConfirmModal } from "@core/ui/ConfirmModal";
import type { RoomBus } from "@app/useLiveRoom";
import {
  GAME_BACKGROUNDS,
  resolveBackdropForState,
  resolveBgmForState,
} from "@modules/party-games/domain/gameAssets";
import { GAME_DESC_KEYS, GAME_TITLE_KEYS, guidanceFor } from "@modules/party-games/domain/gameText";
import { MissionsBoard, TriviaBoard } from "./components/CasualBoards";
import { GameAudioBar } from "./components/GameAudioBar";
import { GameLobby } from "./components/GameLobby";
import { GameStage } from "./components/GameStage";
import { UndercoverBoard } from "./components/UndercoverBoard";
import { useGameAudio } from "./components/useGameAudio";
import { useWakeCue } from "./components/useWakeCue";
import { WerewolfBoard } from "./components/WerewolfBoard";
import { HowToPlayDialog } from "./tutorial/HowToPlayDialog";
import { hasSeenTutorial, markTutorialSeen } from "./tutorial/tutorialScripts";
import { useGameSession, type GameSessionApi } from "./useGameSession";

interface PartyGamesPageProps {
  locale: SupportedLocale;
  user: UserProfile;
  roomCode: string;
  bus: RoomBus;
  onlineIds: string[];
  externalMusicPlaying: boolean;
  onLocaleChange: (locale: SupportedLocale) => void;
}

export function PartyGamesPage({
  locale,
  user,
  roomCode,
  bus,
  onlineIds,
  externalMusicPlaying,
  onLocaleChange,
}: PartyGamesPageProps) {
  const [godView, setGodView] = useState(false);
  const session = useGameSession(roomCode, bus, { godView });
  const [tutorial, setTutorial] = useState<GameKind | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const { pulsing, cue } = useWakeCue(session.wakeSignal);
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);

  const envelope = session.data;
  const game = envelope?.game ?? null;
  const wolfPhase = game?.play?.kind === "werewolf" ? game.play.phase : undefined;
  const phase =
    game?.play && "phase" in game.play ? game.play.phase : (game?.stage ?? null);
  const trackId = resolveBgmForState(game?.kind ?? null, wolfPhase);
  const audio = useGameAudio(trackId, game?.kind ?? null, phase, externalMusicPlaying);

  // First visit to a game's waiting room: explain it before anything starts.
  const lobbyKind = game?.stage === "lobby" ? game.kind : null;
  useEffect(() => {
    if (lobbyKind && !hasSeenTutorial(user.id, lobbyKind)) {
      setTutorial(lobbyKind);
    }
  }, [lobbyKind, user.id]);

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

  const dialog = tutorial ? (
    <HowToPlayDialog
      locale={locale}
      kind={tutorial}
      limits={limitsOf(tutorial)}
      onLocaleChange={onLocaleChange}
      onClose={closeTutorial}
    />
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
              {envelope.canControl ? (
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

  if (!game) {
    return (
      <div className="party-container">
        <section className="party-card party-card--highlight">
          <h1 className="party-h1">{t("games.title")}</h1>
          <p className="party-muted">
            {t(envelope.canControl ? "games.pickGame" : "games.waitHostOpen")}
          </p>
          {errorBanner}
        </section>
        <GameAudioBar locale={locale} trackId={trackId} audio={audio} />
        {catalogCards}
        {dialog}
      </div>
    );
  }

  return (
    <div className={`party-container ${pulsing ? "party-wake-pulse" : ""}`}>
      <section className="party-card party-card--locked-bar">
        <div className="party-row party-row--between">
          <h1 className="party-h1">{t(GAME_TITLE_KEYS[game.kind])}</h1>
          <div className="party-row">
            {howToButton(game.kind)}
            {envelope.canUseGodView && game.stage === "playing" ? (
              <button
                type="button"
                className={`party-chip ${godView ? "party-chip--active" : ""}`}
                aria-pressed={godView}
                onClick={() => setGodView((g) => !g)}
              >
                {t(godView ? "games.godViewOn" : "games.godViewOff")}
              </button>
            ) : null}
            {envelope.canControl && game.stage === "playing" ? (
              <button
                type="button"
                className="party-btn"
                disabled={session.busy}
                onClick={session.advance}
              >
                {t(game.kind === "trivia" ? "games.nextBtn" : "games.advanceBtn")}
              </button>
            ) : null}
            {envelope.canControl ? (
              <button
                type="button"
                className="party-btn party-btn--danger"
                onClick={() => setConfirmEnd(true)}
              >
                {t(game.stage === "lobby" ? "games.closeLobbyBtn" : "games.endGameBtn")}
              </button>
            ) : null}
          </div>
        </div>
        {errorBanner}
      </section>

      {game.stage === "lobby" ? (
        <GameLobby
          locale={locale}
          userId={user.id}
          game={game}
          onlineIds={onlineIds}
          canControl={envelope.canControl}
          busy={session.busy}
          onJoin={session.joinSeat}
          onLeave={session.leaveSeat}
          onRemove={session.removeSeat}
          onStart={session.start}
        />
      ) : (
        <ActiveMatch
          locale={locale}
          userId={user.id}
          game={game}
          session={session}
          onPeek={() => audio.playSfx("card_flip")}
          onTestCue={cue}
        />
      )}

      {/* Below the match, so the action panel stays near the top of a phone screen. */}
      <GameAudioBar locale={locale} trackId={trackId} audio={audio} />

      {/* The next round can be prepared as soon as this one is over. */}
      {game.stage === "finished" && envelope.canControl ? catalogCards : null}

      <ConfirmModal
        open={confirmEnd}
        title={t("games.confirmEndTitle")}
        description={t("games.confirmEndDesc")}
        confirmLabel={t(game.stage === "lobby" ? "games.closeLobbyBtn" : "games.endGameBtn")}
        cancelLabel={t("common.cancel")}
        tone="danger"
        onConfirm={() => {
          setConfirmEnd(false);
          session.end();
        }}
        onCancel={() => setConfirmEnd(false)}
      />
      {dialog}
    </div>
  );
}

function ActiveMatch({
  locale,
  userId,
  game,
  session,
  onPeek,
  onTestCue,
}: {
  locale: SupportedLocale;
  userId: string;
  game: GameView;
  session: GameSessionApi;
  onPeek: () => void;
  onTestCue: () => void;
}) {
  const t = (key: string) => defaultLocalizer.t(locale, key);
  const play = game.play!;
  const onAct = game.stage === "playing" ? session.act : undefined;
  const board = { locale, userId, busy: session.busy, onAct, onPeek };
  const report = game.reports[locale];
  const canReport = play.kind === "werewolf" || play.kind === "undercover";

  return (
    <>
      <GameStage locale={locale} game={game} guidance={guidanceFor(game, userId)}>
        {play.kind === "werewolf" && game.stage === "playing" ? (
          <div className="party-row">
            <button type="button" className="party-chip" onClick={onTestCue}>
              {t("games.testCue")}
            </button>
          </div>
        ) : null}
      </GameStage>

      {game.stage === "finished" && canReport ? (
        <section className="party-card party-card--highlight">
          <div className="party-row party-row--between">
            <h2 className="party-h2">{t("games.battleReportTitle")}</h2>
            {!report ? (
              <button
                type="button"
                className="party-btn party-btn--primary"
                disabled={session.busy}
                onClick={() => session.generateReport(locale)}
              >
                {t("games.generateReportBtn")}
              </button>
            ) : null}
          </div>
          {report ? <p role="status">{report}</p> : null}
        </section>
      ) : null}

      {play.kind === "werewolf" ? <WerewolfBoard {...board} play={play} /> : null}
      {play.kind === "undercover" ? <UndercoverBoard {...board} play={play} /> : null}
      {play.kind === "missions" ? (
        <MissionsBoard locale={locale} busy={session.busy} onAct={onAct} play={play} />
      ) : null}
      {play.kind === "trivia" ? (
        <TriviaBoard locale={locale} busy={session.busy} onAct={onAct} play={play} />
      ) : null}
    </>
  );
}
