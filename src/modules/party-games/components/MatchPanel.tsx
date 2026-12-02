/** One running match: its host controls, then the waiting room or the board. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { GameKind, GameView } from "@domain/gameViews";
import { slotFor } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import { ConfirmModal } from "@core/ui/ConfirmModal";
import type { WakeCue } from "@app/useWakeCue";
import type { RoomBus } from "@app/useLiveRoom";
import { GAME_TITLE_KEYS, guidanceFor } from "@modules/party-games/domain/gameText";
import type { GameSessionApi } from "@modules/party-games/useGameSession";
import { MissionsBoard, TriviaBoard } from "./CasualBoards";
import { PartySfxToggle } from "./PartySfxToggle";
import { CoDrawBoard } from "./CoDrawBoard";
import { DrawChainBoard } from "./DrawChainBoard";
import { DrawGameTable } from "./DrawGameTable";
import { DrawGuessBoard } from "./DrawGuessBoard";
import { GameEffectLayer } from "./GameEffectLayer";
import { GameLobby } from "./GameLobby";
import { GameStage } from "./GameStage";
import { GameTable } from "./GameTable";
import { UndercoverBoard } from "./UndercoverBoard";
import { useGameEffects } from "./useGameEffects";
import type { MicPermissionState } from "./useVoiceInput";
import { WerewolfBoard } from "./WerewolfBoard";

interface MatchPanelProps {
  locale: SupportedLocale;
  userId: string;
  roomCode: string;
  bus: RoomBus;
  game: GameView;
  session: GameSessionApi;
  canControl: boolean;
  onlineIds: string[];
  wake: WakeCue;
  micPermission: MicPermissionState;
  onMicPermissionChange: (next: MicPermissionState) => void;
  onEnsureMicPermission: () => void;
  onOpenPlayAgain?: (kind: GameKind, finishedGameId: string) => void;
  onOpenArtworks?: (() => void) | undefined;
  onEnded?: () => void;
  onBackToHub?: (() => void) | undefined;
  /** "How to play" and other page-level buttons. */
  tools: ReactNode;
  onPeek: () => void;
}

type Pending = "advance" | "end" | null;

const PHONE_QUERY = "(max-width: 649px)";
const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";

export function MatchPanel({
  locale,
  userId,
  roomCode,
  bus,
  game,
  session,
  canControl,
  onlineIds,
  wake,
  micPermission,
  onMicPermissionChange,
  onEnsureMicPermission,
  onOpenPlayAgain,
  onOpenArtworks,
  onEnded,
  onBackToHub,
  tools,
  onPeek,
}: MatchPanelProps) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const [pending, setPending] = useState<Pending>(null);
  const slot = slotFor(game.kind);
  const play = game.play;
  // On a phone the whole match fits one screen (the table); elsewhere the ordinary page.
  const [tableOpen, setTableOpen] = useState(() => window.matchMedia(PHONE_QUERY).matches);
  const tablePlay =
    play && (play.kind === "werewolf" || play.kind === "undercover") && game.stage !== "lobby"
      ? play
      : null;
  const drawTablePlay =
    play &&
    (play.kind === "draw_guess" || play.kind === "draw_chain" || play.kind === "co_draw") &&
    game.stage !== "lobby"
      ? play
      : null;
  const heroShown = game.stage !== "lobby" && play !== null && play.kind !== "missions";
  const effect = useGameEffects(game, window.matchMedia(REDUCED_QUERY).matches);

  const reportable = play?.kind === "werewolf" || play?.kind === "undercover";
  // Request microphone permission once a seated player enters a voice-enabled match.
  useEffect(() => {
    if (reportable && game.stage === "playing" && game.seated) {
      onEnsureMicPermission();
    }
  }, [reportable, game.stage, game.seated, onEnsureMicPermission]);

  // The report is written in the language each player reads, so switching language writes
  // (and shows) the report in the new one without another tap.
  const requested = useRef(new Set<string>());
  useEffect(() => {
    const key = `${game.gameId}:${locale}`;
    if (game.stage !== "finished" || !reportable || game.reports[locale] || requested.current.has(key))
      return;
    requested.current.add(key);
    void session.generateReport(game.gameId, locale);
  }, [game.gameId, game.stage, reportable, game.reports, locale, session]);

  // The quiz is host-paced, so its next step needs no second tap.
  // The Draw Chain reveal runs by itself; the host may only end it between votes.
  const selfPaced = play?.kind === "draw_chain" && play.phase === "reveal";
  const voteOpen = play?.kind === "draw_chain" && Boolean(play.judging?.open);
  const advanceLabel = () => {
    if (play?.kind === "trivia") {
      if (play.phase === "question") return "games.revealBtn";
      return play.questionNumber >= play.questionCount
        ? "games.showResultsBtn"
        : "games.nextBtn";
    }
    if (selfPaced) {
      return "games.drawChain.endRevealBtn";
    }
    if (play && "phase" in play && play.phase === "gallery_vote") {
      return "games.vote.closeBtn";
    }
    if (play?.kind === "co_draw") {
      return "games.coDraw.finishBtn";
    }
    return game.kind === "missions" ? "games.finishMissionsBtn" : "games.advanceBtn";
  };

  const drawTools =
    game.kind === "draw_guess" || game.kind === "draw_chain" ? (
      <>
        {tools}
        <PartySfxToggle locale={locale} device="phone" />
      </>
    ) : (
      tools
    );

  const endCopy =
    game.stage === "lobby"
      ? { button: "games.closeLobbyBtn", desc: "games.confirmCloseLobbyDesc" }
      : game.stage === "finished"
        ? { button: "games.closeMatchBtn", desc: "games.confirmClearDesc" }
        : { button: "games.endGameBtn", desc: "games.confirmEndDesc" };

  const confirm =
    pending === "end"
      ? {
          title: game.stage === "playing" ? "games.confirmEndTitle" : endCopy.button,
          desc: endCopy.desc,
          label: endCopy.button,
        }
      : pending === "advance"
        ? game.kind === "missions"
          ? {
              title: "games.finishMissionsBtn",
              desc: "games.confirmFinishMissionsDesc",
              label: "games.finishMissionsBtn",
            }
          : selfPaced
          ? {
              title: "games.drawChain.endRevealBtn",
              desc: "games.drawChain.endRevealDesc",
              label: "games.drawChain.endRevealBtn",
            }
          : { title: "games.advanceBtn", desc: "games.confirmAdvanceDesc", label: "games.advanceBtn" }
        : null;

  const controls = (
    <>
      {drawTools}
      {canControl && game.stage === "playing" && !voteOpen ? (
        <button
          type="button"
          className="party-btn"
          disabled={session.busy}
          onClick={() =>
            game.kind === "trivia" ? void session.advance(game.gameId) : setPending("advance")
          }
        >
          {t(advanceLabel())}
        </button>
      ) : null}
      {canControl && game.stage === "finished" ? (
        <button
          type="button"
          className="party-btn party-btn--primary"
          disabled={session.busy}
          onClick={() =>
            onOpenPlayAgain
              ? onOpenPlayAgain(game.kind, game.gameId)
              : void session.openLobby(game.kind, game.gameId)
          }
        >
          {t("games.playAgainBtn")}
        </button>
      ) : null}
      {canControl ? (
        <button
          type="button"
          className="party-btn party-btn--danger"
          onClick={() => setPending("end")}
        >
          {t(endCopy.button)}
        </button>
      ) : null}
    </>
  );

  const confirmDialog = (
    <ConfirmModal
      open={confirm !== null}
      title={confirm ? t(confirm.title) : ""}
      description={confirm ? t(confirm.desc) : undefined}
      confirmLabel={confirm ? t(confirm.label) : ""}
      cancelLabel={t("common.cancel")}
      tone="danger"
      onConfirm={() => {
        if (pending === "end") {
          void session.end(game.gameId).then(() => onEnded?.());
        } else {
          void session.advance(game.gameId);
        }
        setPending(null);
      }}
      onCancel={() => setPending(null)}
    />
  );

  if (tableOpen && tablePlay) {
    return (
      <>
        <GameTable
          locale={locale}
          userId={userId}
          game={game}
          play={tablePlay}
          busy={session.busy}
          micPermission={micPermission}
          onMicPermissionChange={onMicPermissionChange}
          onAct={
            game.stage === "playing"
              ? (action) => void session.act(game.gameId, action)
              : undefined
          }
          onPeek={onPeek}
          onClose={() => {
            setTableOpen(false);
            if (!game.seated && onBackToHub) {
              onBackToHub();
            }
          }}
          menu={
            <div className="gt-menu">
              <div className="gt-menu__section">
                <div className="gt-menu__row">
                  {tools}
                  <button type="button" className="party-btn" onClick={() => setTableOpen(false)}>
                    {t("games.table.classic")}
                  </button>
                </div>
                {onBackToHub ? (
                  <button
                    type="button"
                    className="party-btn"
                    onClick={() => {
                      setTableOpen(false);
                      onBackToHub();
                    }}
                  >
                    ← {t("games.backToHub")}
                  </button>
                ) : null}
              </div>
              {game.stage === "playing" && game.seated ? (
                <div className="gt-menu__section">
                  <div className="gt-menu__row">
                    <button type="button" className="party-chip" onClick={wake.cue}>
                      {t("games.testCue")}
                    </button>
                    <button
                      type="button"
                      className={`party-chip ${wake.muted ? "party-chip--active" : ""}`}
                      aria-pressed={wake.muted}
                      onClick={wake.toggleMuted}
                    >
                      {t("games.muteWake")}
                    </button>
                  </div>
                </div>
              ) : null}
              {canControl ? (
                <div className="gt-menu__section gt-menu__section--host">
                  {game.stage === "playing" ? (
                    <button
                      type="button"
                      className="party-btn"
                      disabled={session.busy}
                      onClick={() => setPending("advance")}
                    >
                      {t(advanceLabel())}
                    </button>
                  ) : null}
                  {game.stage === "finished" ? (
                    <button
                      type="button"
                      className="party-btn party-btn--primary"
                      disabled={session.busy}
                      onClick={() =>
                        onOpenPlayAgain
                          ? onOpenPlayAgain(game.kind, game.gameId)
                          : void session.openLobby(game.kind, game.gameId)
                      }
                    >
                      {t("games.playAgainBtn")}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="party-btn party-btn--danger"
                    onClick={() => setPending("end")}
                  >
                    {t(endCopy.button)}
                  </button>
                </div>
              ) : null}
            </div>
          }
        />
        {confirmDialog}
        <GameEffectLayer locale={locale} effect={effect} />
      </>
    );
  }

  if (tableOpen && drawTablePlay) {
    return (
      <>
        <DrawGameTable
          locale={locale}
          userId={userId}
          roomCode={roomCode}
          bus={bus}
          game={game}
          play={drawTablePlay}
          busy={session.busy}
          canControl={canControl}
          error={session.error ? errorText(locale, session.error) : null}
          onAct={
            game.stage === "playing"
              ? (action) => void session.act(game.gameId, action)
              : undefined
          }
          onAdvance={game.stage === "playing" ? () => setPending("advance") : undefined}
          onOpenArtworks={onOpenArtworks}
          onPlayAgain={() =>
            onOpenPlayAgain
              ? onOpenPlayAgain(game.kind, game.gameId)
              : void session.openLobby(game.kind, game.gameId)
          }
          onClose={() => {
            setTableOpen(false);
            if (!game.seated && onBackToHub) {
              onBackToHub();
            }
          }}
          menu={
            <div className="gt-menu">
              <div className="gt-menu__section">
                <div className="gt-menu__row">
                  {drawTools}
                  <button type="button" className="party-btn" onClick={() => setTableOpen(false)}>
                    {t("games.table.classic")}
                  </button>
                </div>
                {onBackToHub ? (
                  <button
                    type="button"
                    className="party-btn"
                    onClick={() => {
                      setTableOpen(false);
                      onBackToHub();
                    }}
                  >
                    ← {t("games.backToHub")}
                  </button>
                ) : null}
              </div>
              {canControl ? (
                <div className="gt-menu__section gt-menu__section--host">
                  {game.stage === "playing" && !voteOpen ? (
                    <button
                      type="button"
                      className="party-btn"
                      disabled={session.busy}
                      onClick={() => setPending("advance")}
                    >
                      {t(advanceLabel())}
                    </button>
                  ) : null}
                  {game.stage === "finished" ? (
                    <button
                      type="button"
                      className="party-btn party-btn--primary"
                      disabled={session.busy}
                      onClick={() =>
                        onOpenPlayAgain
                          ? onOpenPlayAgain(game.kind, game.gameId)
                          : void session.openLobby(game.kind, game.gameId)
                      }
                    >
                      {t("games.playAgainBtn")}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="party-btn party-btn--danger"
                    onClick={() => setPending("end")}
                  >
                    {t(endCopy.button)}
                  </button>
                </div>
              ) : null}
            </div>
          }
        />
        {confirmDialog}
        <GameEffectLayer locale={locale} effect={effect} />
      </>
    );
  }

  return (
    <div className="party-container" data-slot={slot}>
      <section className="party-card party-card--locked-bar">
        <div className="party-row party-row--between">
          {/* The stage banner below already names the game while a match is on. */}
          {heroShown ? null : <h2 className="party-h2">{t(GAME_TITLE_KEYS[game.kind])}</h2>}
          <div className="party-row">
            {onBackToHub ? (
              <button type="button" className="party-btn" onClick={onBackToHub}>
                ← {t("games.backToHub")}
              </button>
            ) : null}
            {tablePlay || drawTablePlay ? (
              <button
                type="button"
                className="party-btn party-btn--accent"
                onClick={() => setTableOpen(true)}
              >
                {t("games.table.open")}
              </button>
            ) : null}
            {controls}
          </div>
        </div>
      </section>

      {game.stage === "lobby" || !play ? (
        <GameLobby
          locale={locale}
          userId={userId}
          game={game}
          onlineIds={onlineIds}
          canControl={canControl}
          busy={session.busy}
          onJoin={() => {
            if (game.kind === "werewolf" || game.kind === "undercover") {
              onEnsureMicPermission();
            }
            void session.joinSeat(game.gameId);
          }}
          onLeave={() => void session.leaveSeat(game.gameId)}
          onRemove={(target) => void session.removeSeat(game.gameId, target)}
          onStart={() => {
            if (game.kind === "werewolf" || game.kind === "undercover") {
              onEnsureMicPermission();
            }
            void session.start(game.gameId);
          }}
          onSpeechSeconds={(seconds) => void session.setSpeechSeconds(game.gameId, seconds)}
        />
      ) : (
        <ActiveMatch
          locale={locale}
          userId={userId}
          roomCode={roomCode}
          bus={bus}
          game={game}
          session={session}
          wake={wake}
          micPermission={micPermission}
          onMicPermissionChange={onMicPermissionChange}
          onOpenArtworks={onOpenArtworks}
          onPeek={onPeek}
        />
      )}

      {confirmDialog}
      <GameEffectLayer locale={locale} effect={effect} />
    </div>
  );
}

function ActiveMatch({
  locale,
  userId,
  roomCode,
  bus,
  game,
  session,
  wake,
  micPermission,
  onMicPermissionChange,
  onOpenArtworks,
  onPeek,
}: {
  locale: SupportedLocale;
  userId: string;
  roomCode: string;
  bus: RoomBus;
  game: GameView;
  session: GameSessionApi;
  wake: WakeCue;
  micPermission: MicPermissionState;
  onMicPermissionChange: (next: MicPermissionState) => void;
  onOpenArtworks?: (() => void) | undefined;
  onPeek: () => void;
}) {
  const t = (key: string) => defaultLocalizer.t(locale, key);
  const play = game.play!;
  const onAct =
    game.stage === "playing"
      ? (action: Parameters<GameSessionApi["act"]>[1]) => void session.act(game.gameId, action)
      : undefined;
  const board = {
    locale,
    userId,
    busy: session.busy,
    onAct,
    onPeek,
    micPermission,
    onMicPermissionChange,
  };
  const report = game.reports[locale];
  const canReport = play.kind === "werewolf" || play.kind === "undercover";
  const missions = play.kind === "missions";
  // Playing late is fine for missions: they run for the whole evening.
  const canJoinLate = missions && game.stage === "playing" && !game.seated;

  return (
    <>
      {missions ? null : (
        <GameStage locale={locale} game={game} guidance={guidanceFor(game, userId)} />
      )}

      {canJoinLate ? (
        <button
          type="button"
          className="party-btn party-btn--accent"
          disabled={session.busy}
          onClick={() => void session.joinSeat(game.gameId)}
        >
          {t("games.joinMissionsBtn")}
        </button>
      ) : null}

      {game.stage === "finished" && canReport ? (
        <section className="party-card party-card--highlight">
          <div className="party-row party-row--between">
            <h2 className="party-h2">{t("games.battleReportTitle")}</h2>
            {!report ? (
              <button
                type="button"
                className="party-btn party-btn--primary"
                disabled={session.busy}
                onClick={() => void session.generateReport(game.gameId, locale)}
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
      {play.kind === "draw_guess" ? (
        <DrawGuessBoard
          locale={locale}
          roomCode={roomCode}
          gameId={game.gameId}
          bus={bus}
          play={play}
          busy={session.busy}
          onAct={onAct}
          onOpenArtworks={onOpenArtworks}
        />
      ) : null}
      {play.kind === "draw_chain" ? (
        <DrawChainBoard
          locale={locale}
          roomCode={roomCode}
          gameId={game.gameId}
          play={play}
          busy={session.busy}
          timerEndsAt={game.timerEndsAt}
          onAct={onAct}
          onOpenArtworks={onOpenArtworks}
        />
      ) : null}
      {play.kind === "co_draw" ? (
        <CoDrawBoard
          locale={locale}
          userId={userId}
          roomCode={roomCode}
          gameId={game.gameId}
          bus={bus}
          play={play}
          onOpenArtworks={onOpenArtworks}
        />
      ) : null}
      {play.kind === "missions" ? (
        <MissionsBoard locale={locale} busy={session.busy} onAct={onAct} play={play} />
      ) : null}
      {play.kind === "trivia" ? (
        <TriviaBoard locale={locale} busy={session.busy} onAct={onAct} play={play} />
      ) : null}

      {canReport && game.stage === "playing" && game.seated ? (
        <div className="party-row">
          <button type="button" className="party-chip" onClick={wake.cue}>
            {t("games.testCue")}
          </button>
          <button
            type="button"
            className={`party-chip ${wake.muted ? "party-chip--active" : ""}`}
            aria-pressed={wake.muted}
            onClick={wake.toggleMuted}
          >
            {t("games.muteWake")}
          </button>
        </div>
      ) : null}
    </>
  );
}
