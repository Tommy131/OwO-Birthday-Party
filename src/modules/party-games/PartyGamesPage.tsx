import { useEffect, useRef, useState } from "react";
import { slotFor, type GameKind, type GameView } from "@domain/gameViews";
import type { SupportedLocale, UserProfile } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import type { RoomBus } from "@app/useLiveRoom";
import type { WakeCue } from "@app/useWakeCue";
import { publishGameAudio } from "@core/audio/gameAudioChannel";
import {
  GAME_BACKGROUNDS,
  GAME_BGM_TRACKS,
  resolveBackdropForState,
  resolveBgmForState,
} from "@modules/party-games/domain/gameAssets";
import { GAME_DESC_KEYS, GAME_TITLE_KEYS } from "@modules/party-games/domain/gameText";
import { GameCarousel } from "./components/GameCarousel";
import { MatchPanel } from "./components/MatchPanel";
import { useGameAudio } from "./components/useGameAudio";
import {
  checkMicPermission,
  requestMicPermission,
  type MicPermissionState,
} from "./components/useVoiceInput";
import { HowToPlayDialog } from "./tutorial/HowToPlayDialog";
import { hasSeenTutorial, markTutorialSeen } from "./tutorial/tutorialScripts";
import { useGameSession } from "./useGameSession";
import { PartyIcon } from "@core/ui/icons";

/** Where each room's games page was left, surviving the page unmounting on a tab switch. */
const navMemory = new Map<string, { selectedGameId: string | null; dismissedKeys: string[] }>();

interface PartyGamesPageProps {
  locale: SupportedLocale;
  user: UserProfile;
  roomCode: string;
  bus: RoomBus;
  onlineIds: string[];
  wake: WakeCue;
  externalMusicPlaying: boolean;
  onLocaleChange: (locale: SupportedLocale) => void;
  onOpenArtworks?: (() => void) | undefined;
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
  onOpenArtworks,
}: PartyGamesPageProps) {
  const [godView, setGodView] = useState(false);
  // Kept across tab switches, so coming back lands where the player left off (usually the hub).
  const [selectedGameId, setSelectedGameId] = useState<string | null>(
    () => navMemory.get(roomCode)?.selectedGameId ?? null
  );
  const [dismissedKeys, setDismissedKeys] = useState<string[]>(
    () => navMemory.get(roomCode)?.dismissedKeys ?? []
  );
  useEffect(() => {
    navMemory.set(roomCode, { selectedGameId, dismissedKeys });
  }, [roomCode, selectedGameId, dismissedKeys]);
  const [micPermission, setMicPermission] = useState<MicPermissionState>("prompt");
  const session = useGameSession(roomCode, bus, { godView, gameId: selectedGameId });
  const [tutorial, setTutorial] = useState<GameKind | null>(null);
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);

  useEffect(() => {
    void checkMicPermission().then(setMicPermission);
  }, []);

  const ensureMicPermission = () => {
    if (micPermission === "prompt") {
      void requestMicPermission().then(setMicPermission);
    }
  };

  const envelope = session.data;
  const allGames = envelope?.games ?? [];
  const boardGames = allGames.filter((g) => g.kind !== "missions");
  const side = envelope?.side ?? null;

  // A game the player stepped out of stays out until its stage changes (e.g. it starts).
  const isDismissed = (g: GameView) => dismissedKeys.includes(`${g.gameId}:${g.stage}`);
  const myActiveBoardGame =
    boardGames.find((g) => g.seated && g.stage !== "finished" && !isDismissed(g)) ?? null;
  const myFinishedBoardGame = !myActiveBoardGame
    ? (boardGames.find((g) => g.seated && g.stage === "finished" && !isDismissed(g)) ?? null)
    : null;
  const myBoardGame = myActiveBoardGame ?? myFinishedBoardGame;
  const selectedGame = selectedGameId
    ? allGames.find((g) => g.gameId === selectedGameId) ?? null
    : null;
  const singleOpenLobby =
    !myBoardGame &&
    !selectedGame &&
    boardGames.length === 1 &&
    boardGames[0]!.stage === "lobby" &&
    !isDismissed(boardGames[0]!)
      ? boardGames[0]!
      : null;
  // An explicit pick wins over automatic focus.
  const focusedGame = selectedGame ?? myBoardGame ?? singleOpenLobby;

  const audioGame = focusedGame ?? side;
  const activePhase =
    audioGame?.play?.kind === "werewolf" || audioGame?.play?.kind === "undercover"
      ? audioGame.play.phase
      : undefined;
  const phase =
    audioGame?.play && "phase" in audioGame.play
      ? audioGame.play.phase
      : (audioGame?.stage ?? null);
  const trackId = resolveBgmForState(audioGame?.kind ?? null, activePhase);
  const audio = useGameAudio(trackId, audioGame?.kind ?? null, phase, externalMusicPlaying);

  // The music player hosts the game-music controls; hand them over while this page is open.
  const trackTitleKey = GAME_BGM_TRACKS[trackId].titleKey;
  const { playing, muted, sfxEnabled, volume } = audio;
  useEffect(() => {
    publishGameAudio({
      trackTitleKey,
      playing,
      muted,
      sfxEnabled,
      volume,
      togglePlaying: audio.togglePlaying,
      toggleMuted: audio.toggleMuted,
      toggleSfx: audio.toggleSfx,
      setVolume: audio.setVolume,
    });
    // The toggles only depend on the state listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackTitleKey, playing, muted, sfxEnabled, volume]);
  useEffect(() => () => publishGameAudio(null), []);

  const missionStateRef =useRef<{ submitted: number; completed: number } | null>(null);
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

  // First visit to a focused game's waiting room: explain it before anything starts.
  const lobbyKind =
    [focusedGame, side].find((m) => m?.stage === "lobby" && !hasSeenTutorial(user.id, m.kind))
      ?.kind ?? null;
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

  // Only missions has a single active slot per room; board games can run concurrently.
  const isMissionsOccupied = side !== null && side.stage !== "finished";
  // One user may hold at most one waiting lobby at a time across all games.
  const myOpenLobby =
    allGames.find(
      (g) =>
        g.stage === "lobby" &&
        (g.createdByUserId === user.id || (!g.createdByUserId && user.role === "host"))
    ) ?? null;

  const handleOpenLobby = async (kind: GameKind, playAgainGameId?: string) => {
    if (kind === "werewolf" || kind === "undercover") {
      ensureMicPermission();
    }
    const createdId = await session.openLobby(kind, playAgainGameId);
    if (createdId && kind !== "missions") {
      setSelectedGameId(createdId);
    }
  };

  const panel = (match: GameView) => {
    const canGodView = match.canUseGodView ?? envelope.canUseGodView;
    return (
      <MatchPanel
        // A new match starts with fresh selections and dialogs.
        key={match.gameId}
        locale={locale}
        userId={user.id}
        roomCode={roomCode}
        bus={bus}
        game={match}
        session={session}
        canControl={envelope.canControl}
        onlineIds={onlineIds}
        wake={wake}
        micPermission={micPermission}
        onMicPermissionChange={setMicPermission}
        onEnsureMicPermission={ensureMicPermission}
        onOpenPlayAgain={(kind, finishedId) => void handleOpenLobby(kind, finishedId)}
        onOpenArtworks={onOpenArtworks}
        onEnded={() => {
          if (selectedGameId === match.gameId) setSelectedGameId(null);
        }}
        onBackToHub={
          canReturnToHub && match.gameId === focusedGame?.gameId ? returnToHub : undefined
        }
        onPeek={() => audio.playSfx("card_flip")}
        tools={
          <>
            {howToButton(match.kind)}
            {/* Missions can start while a board game is running. */}
            {match.kind !== "missions" && match === focusedGame &&
            !side &&
            !myOpenLobby &&
            envelope.canControl &&
            !showCatalog ? (
              <button
                type="button"
                className="party-btn"
                disabled={session.busy}
                onClick={() => void handleOpenLobby("missions")}
              >
                {t("games.openMissionsBtn")}
              </button>
            ) : null}
            {canGodView && match.stage === "playing" && slotFor(match.kind) === "main" ? (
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
  };

  const catalogCards = (
    <>
      {envelope.canControl && myOpenLobby ? (
        <section className="party-card">
          <div className="party-banner party-row party-row--between" role="status">
            <span>
              {t("games.lobbyAlreadyOpenHint", { game: t(GAME_TITLE_KEYS[myOpenLobby.kind]) })}
            </span>
            {focusedGame?.gameId !== myOpenLobby.gameId &&
            myOpenLobby.kind !== "missions" ? (
              <button
                type="button"
                className="party-btn party-btn--accent"
                onClick={() => setSelectedGameId(myOpenLobby.gameId)}
              >
                {t("games.goToMyLobbyBtn")}
              </button>
            ) : null}
          </div>
        </section>
      ) : null}
      <GameCarousel
        locale={locale}
        slides={envelope.catalog
          .filter(({ kind }) => kind !== "missions")
          .map(({ kind, limits }) => {
            const occupied =
              Boolean(myOpenLobby) || (kind === "missions" && isMissionsOccupied);
            return {
              key: kind,
              title: t(GAME_TITLE_KEYS[kind]),
              content: (
                <section className="party-card game-lobby-card" data-game={kind}>
                  <img
                    src={
                      GAME_BACKGROUNDS[
                        resolveBackdropForState(
                          kind,
                          kind === "werewolf" ? "night_wolf" : undefined
                        )
                      ]
                    }
                    alt=""
                    draggable={false}
                    className="game-lobby-card__art"
                  />
                  <div className="game-lobby-card__body">
                    <h2 className="party-h2">{t(GAME_TITLE_KEYS[kind])}</h2>
                    <p className="party-muted">{t(GAME_DESC_KEYS[kind])}</p>
                    <span className="party-badge">
                      {t("games.playersNeeded", { ...limits })}
                    </span>
                    <div className="party-row">
                      {howToButton(kind)}
                      {envelope.canControl && !occupied ? (
                        <button
                          type="button"
                          className="party-btn party-btn--primary"
                          disabled={session.busy}
                          onClick={() => void handleOpenLobby(kind)}
                        >
                          {t("games.openLobbyBtn")}
                        </button>
                      ) : null}
                    </div>
                  </div>
                </section>
              ),
            };
          })}
      />
    </>
  );

  const activeHubCards =
    !focusedGame && boardGames.length > 0 ? (
      <section className="party-card">
        <h2 className="party-h2">{t("games.activeMatchesTitle")}</h2>
        <ul className="party-list">
          {boardGames.map((g) => (
            <li key={g.gameId} className="party-list__item games-hub-item">
              <div className="games-hub-item__info">
                <div className="party-row">
                  <strong>{t(GAME_TITLE_KEYS[g.kind])}</strong>
                  <span
                    className={`party-badge ${
                      g.stage === "playing"
                        ? "party-badge--playing"
                        : g.stage === "lobby"
                          ? "party-badge--ok"
                          : ""
                    }`}
                  >
                    {t(`games.stage.${g.stage}`)}
                  </span>
                  <span className="party-badge party-mono">
                    {t("games.playerRange", { count: g.seats.length, ...g.limits })}
                  </span>
                </div>
                {g.seats.length > 0 ? (
                  <p className="party-muted">{g.seats.map((s) => s.name).join(" · ")}</p>
                ) : null}
              </div>
              <div className="party-row">
                {g.stage === "lobby" && !g.seated ? (
                  <button
                    type="button"
                    className="party-btn party-btn--accent"
                    disabled={session.busy || g.seats.length >= g.limits.max}
                    onClick={async () => {
                      if (g.kind === "werewolf" || g.kind === "undercover") {
                        ensureMicPermission();
                      }
                      await session.joinSeat(g.gameId);
                      setSelectedGameId(g.gameId);
                    }}
                  >
                    {t("games.joinSeat")}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="party-btn"
                  onClick={() => setSelectedGameId(g.gameId)}
                >
                  {t(
                    g.stage === "lobby"
                      ? "games.viewLobby"
                      : g.stage === "playing"
                        ? "games.watchLive"
                        : "games.viewResults"
                  )}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>
    ) : null;

  // Any open game, even one the player is seated in, can be left for the hub.
  const canReturnToHub = Boolean(focusedGame);

  const returnToHub = () => {
    // Leave every game the player would otherwise be pulled back into, not just this one.
    const leaving = boardGames.filter(
      (g) => g.gameId === focusedGame?.gameId || g.seated || g.stage === "lobby"
    );
    setDismissedKeys((prev) => [
      ...prev,
      ...leaving.map((g) => `${g.gameId}:${g.stage}`).filter((key) => !prev.includes(key)),
    ]);
    setSelectedGameId(null);
  };

  // Looking at one game must not hide a waiting room that opened elsewhere (the app-wide
  // notice is not shown on this page). Without a focused game the hub already lists them.
  const newLobbies =
    focusedGame && !(focusedGame.seated && focusedGame.stage === "playing")
      ? boardGames.filter(
          (g) =>
            g.stage === "lobby" &&
            !g.seated &&
            g.gameId !== focusedGame.gameId &&
            !isDismissed(g)
        )
      : [];

  // Unseated players (or seated players whose match finished) can browse/open other games.
  const showCatalog =
    !(focusedGame?.seated && focusedGame.stage !== "finished") &&
    (!focusedGame || focusedGame.stage === "lobby" || focusedGame.stage === "finished") &&
    (boardGames.length === 0 || envelope.canControl);

  return (
    <div className="party-container">
      {/* Once a game is open, its own card is the only header. */}
      {focusedGame ? (
        errorBanner
      ) : (
        <section
          className={`party-card party-card--highlight ${side ? "games-intro--compact" : ""}`}
        >
          <h1 className="party-h1">{t("games.title")}</h1>
          {boardGames.length === 0 ? (
            <p className="party-muted">
              {t(envelope.canControl ? "games.pickGame" : "games.waitHostOpen")}
            </p>
          ) : null}
          {errorBanner}
        </section>
      )}

      {activeHubCards}
      {newLobbies.map((g) => (
        <div key={g.gameId} className="party-banner party-row party-row--between" role="status">
          <span className="app-alert__text"><PartyIcon name="dice" /> {t("app.lobbyOpen", { game: t(GAME_TITLE_KEYS[g.kind]) })}</span>
          <button
            type="button"
            className="party-btn party-btn--accent"
            onClick={() => setSelectedGameId(g.gameId)}
          >
            {t("games.viewLobby")}
          </button>
        </div>
      ))}
      {focusedGame ? panel(focusedGame) : null}
      {side && focusedGame?.gameId !== side.gameId ? panel(side) : null}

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
