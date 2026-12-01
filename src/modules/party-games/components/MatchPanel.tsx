/** One running match: its host controls, then the waiting room or the board. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { GameView } from "@domain/gameViews";
import { slotFor } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { ConfirmModal } from "@core/ui/ConfirmModal";
import type { WakeCue } from "@app/useWakeCue";
import { GAME_TITLE_KEYS, guidanceFor } from "@modules/party-games/domain/gameText";
import type { GameSessionApi } from "@modules/party-games/useGameSession";
import { MissionsBoard, TriviaBoard } from "./CasualBoards";
import { GameEffectLayer } from "./GameEffectLayer";
import { GameLobby } from "./GameLobby";
import { GameStage } from "./GameStage";
import { GameTable } from "./GameTable";
import { UndercoverBoard } from "./UndercoverBoard";
import { useGameEffects } from "./useGameEffects";
import { WerewolfBoard } from "./WerewolfBoard";

interface MatchPanelProps {
  locale: SupportedLocale;
  userId: string;
  game: GameView;
  session: GameSessionApi;
  canControl: boolean;
  onlineIds: string[];
  wake: WakeCue;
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
  game,
  session,
  canControl,
  onlineIds,
  wake,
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
  const effect = useGameEffects(game, window.matchMedia(REDUCED_QUERY).matches);

  const reportable = play?.kind === "werewolf" || play?.kind === "undercover";
  // The report is written in the language each player reads, so switching language writes
  // (and shows) the report in the new one without another tap.
  const requested = useRef(new Set<string>());
  useEffect(() => {
    const key = `${game.gameId}:${locale}`;
    if (game.stage !== "finished" || !reportable || game.reports[locale] || requested.current.has(key)) return;
    requested.current.add(key);
    session.generateReport(locale);
  }, [game.gameId, game.stage, reportable, game.reports, locale, session]);


  // The quiz is host-paced, so its next step needs no second tap.
  const advanceLabel = () => {
    if (play?.kind === "trivia") {
      if (play.phase === "question") return "games.revealBtn";
      return play.questionNumber >= play.questionCount
        ? "games.showResultsBtn"
        : "games.nextBtn";
    }
    return game.kind === "missions" ? "games.finishMissionsBtn" : "games.advanceBtn";
  };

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
          : { title: "games.advanceBtn", desc: "games.confirmAdvanceDesc", label: "games.advanceBtn" }
        : null;

  const controls = (
    <>
      {tools}
      {canControl && game.stage === "playing" ? (
        <button
          type="button"
          className="party-btn"
          disabled={session.busy}
          onClick={() => (game.kind === "trivia" ? session.advance(slot) : setPending("advance"))}
        >
          {t(advanceLabel())}
        </button>
      ) : null}
      {canControl && game.stage === "finished" ? (
        <button
          type="button"
          className="party-btn party-btn--primary"
          disabled={session.busy}
          onClick={() => session.openLobby(game.kind)}
        >
          {t("games.playAgainBtn")}
        </button>
      ) : null}
      {canControl ? (
        <button type="button" className="party-btn party-btn--danger" onClick={() => setPending("end")}>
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
        if (pending === "end") session.end(slot);
        else session.advance(slot);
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
          onAct={game.stage === "playing" ? session.act : undefined}
          onPeek={onPeek}
          onClose={() => setTableOpen(false)}
          menu={
            <div className="gt-menu">
              {controls}
              {game.stage === "playing" && game.seated ? (
                <>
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
                </>
              ) : null}
              <button type="button" className="party-btn" onClick={() => setTableOpen(false)}>
                {t("games.table.classic")}
              </button>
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
          <h2 className="party-h2">{t(GAME_TITLE_KEYS[game.kind])}</h2>
          <div className="party-row">
            {tablePlay ? (
              <button type="button" className="party-btn party-btn--accent" onClick={() => setTableOpen(true)}>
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
          onJoin={() => session.joinSeat(slot)}
          onLeave={() => session.leaveSeat(slot)}
          onRemove={(target) => session.removeSeat(slot, target)}
          onStart={() => session.start(slot)}
          onSpeechSeconds={session.setSpeechSeconds}
        />
      ) : (
        <ActiveMatch
          locale={locale}
          userId={userId}
          game={game}
          session={session}
          wake={wake}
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
  game,
  session,
  wake,
  onPeek,
}: {
  locale: SupportedLocale;
  userId: string;
  game: GameView;
  session: GameSessionApi;
  wake: WakeCue;
  onPeek: () => void;
}) {
  const t = (key: string) => defaultLocalizer.t(locale, key);
  const play = game.play!;
  const onAct = game.stage === "playing" ? session.act : undefined;
  const board = { locale, userId, busy: session.busy, onAct, onPeek };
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
          onClick={() => session.joinSeat("side")}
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
