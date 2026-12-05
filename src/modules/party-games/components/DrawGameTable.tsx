/**
 * Full-viewport single-screen stage for Draw & Guess, Draw Chain, and Co-Draw on narrow mobile
 * viewports: fits top bar, live canvas, player strip, feed, and input inside 100dvh with no
 * outer scrolling.
 */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { CO_DRAW_MAX_STROKES } from "@domain/drawing";
import type {
  CoDrawView,
  DrawChainView,
  DrawGuessView,
  GameAction,
  GameView,
} from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import type { RoomBus } from "@app/useLiveRoom";
import { defaultLocalizer } from "@core/i18n/localizer";
import { formatClock, useCountdown } from "@core/ui/useCountdown";
import { PartyIcon } from "@core/ui/icons";
import {
  GAME_BACKGROUNDS,
  resolveBackdropForState,
} from "@modules/party-games/domain/gameAssets";
import { GAME_TITLE_KEYS } from "@modules/party-games/domain/gameText";
import { DrawingCanvas } from "./DrawingCanvas";
import { PlayerAvatar } from "./PlayerAvatar";
import {
  chainText,
  GalleryVote,
  GuessFeed,
  WordChoices,
  WordShape,
} from "./DrawShared";
import { ChainStory } from "./ChainStory";
import { DrawSummary } from "./DrawSummary";
import { useAutoSubmitText } from "./useAutoSubmitText";
import { NO_STROKES, useLiveStrokes } from "./useLiveStrokes";
import "../gameTable.css";

type DrawPlay = DrawGuessView | DrawChainView | CoDrawView;

interface DrawGameTableProps {
  locale: SupportedLocale;
  userId: string;
  roomCode: string;
  bus: RoomBus;
  game: GameView;
  play: DrawPlay;
  busy: boolean;
  canControl: boolean;
  /** The page's error banner is behind this full-screen table, so it is repeated here. */
  error?: string | null | undefined;
  onAct?: ((action: GameAction) => void) | undefined;
  onAdvance?: (() => void) | undefined;
  onOpenArtworks?: (() => void) | undefined;
  onPlayAgain?: (() => void) | undefined;
  menu: ReactNode;
  onClose: () => void;
}

/** Seat colours live in the theme tokens. */
const SEAT_COLOR_COUNT = 8;

export function DrawGameTable({
  locale,
  userId,
  roomCode,
  bus,
  game,
  play,
  busy,
  canControl,
  error,
  onAct,
  onAdvance,
  onOpenArtworks,
  onPlayAgain,
  menu,
  onClose,
}: DrawGameTableProps) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const remaining = useCountdown(game.timerEndsAt);
  const [menuOpen, setMenuOpen] = useState(false);
  const [textInput, setTextInput] = useState("");
  const feedRef = useRef<HTMLUListElement | null>(null);

  const drawGuess = play.kind === "draw_guess" ? play : null;
  const drawChain = play.kind === "draw_chain" ? play : null;
  const coDraw = play.kind === "co_draw" ? play : null;

  const serverStrokes = drawGuess
    ? drawGuess.strokes
    : coDraw
      ? coDraw.strokes
      : (drawChain?.myAssignment?.myStrokes ?? NO_STROKES);

  const syncKey = drawGuess
    ? `dg:${drawGuess.round}:${drawGuess.phase}`
    : drawChain
      ? `dc:${drawChain.stepNumber}:${drawChain.phase}:${drawChain.myAssignment?.bookIndex ?? -1}`
      : `cd:${coDraw?.phase ?? ""}`;

  const {
    strokes: liveStrokes,
    applyOp: handleCanvasOp,
    failed: drawFailed,
  } = useLiveStrokes({
    roomCode,
    gameId: game.gameId,
    userId,
    role: drawChain || drawGuess?.canDraw ? "owner" : coDraw?.canDraw ? "shared" : "viewer",
    serverStrokes,
    syncKey,
    bus: drawChain ? undefined : bus,
    round: drawGuess?.round,
    maxStrokes: coDraw ? CO_DRAW_MAX_STROKES : undefined,
    tagAuthor: Boolean(coDraw),
  });

  useEffect(() => {
    setTextInput("");
  }, [syncKey]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  useEffect(() => {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, [drawGuess?.guesses.length]);

  const writingChain = Boolean(
    drawChain &&
      (drawChain.phase === "write_prompt" || drawChain.phase === "guess_step") &&
      drawChain.myAssignment &&
      !drawChain.myAssignment.submitted
  );
  useAutoSubmitText(
    remaining,
    textInput,
    syncKey,
    writingChain && onAct
      ? (text) => onAct({ type: "draw_chain_submit_text", text })
      : undefined
  );

  const handleSubmitText = (evt: FormEvent) => {
    evt.preventDefault();
    const clean = textInput.trim();
    if (!clean || !onAct) return;
    if (drawGuess) {
      onAct({ type: "draw_guess_submit", text: clean });
    } else if (drawChain) {
      onAct({ type: "draw_chain_submit_text", text: clean });
    }
    setTextInput("");
  };

  const backdropUrl = GAME_BACKGROUNDS[resolveBackdropForState(game.kind)];

  // Top bar center prompt & right badge
  let topCenter = t(GAME_TITLE_KEYS[game.kind]);
  let topBadge = "";
  if (drawGuess) {
    topBadge = t("games.points", { score: drawGuess.scores[userId] ?? 0 });
    topCenter = t("games.drawGuess.roundOf", {
      round: drawGuess.round,
      total: drawGuess.totalRounds,
    });
    const word = drawGuess.revealedWord ?? drawGuess.secretWord;
    if (drawGuess.phase === "drawing" && word) {
      topCenter = defaultLocalizer.pick(word, locale);
    } else if (drawGuess.phase === "drawing" && drawGuess.category) {
      topCenter = `${defaultLocalizer.pick(drawGuess.category, locale)} · ${topCenter}`;
    } else if (drawGuess.phase === "round_reveal" && word) {
      topCenter = `${drawGuess.solvers.length > 0 ? "✓" : "⏱"} ${defaultLocalizer.pick(word, locale)}`;
    }
    if (drawGuess.phase === "gallery_vote") topCenter = t("games.vote.title");
    if (drawGuess.phase === "game_over") topCenter = t("games.drawGuess.gameOverTitle");
  } else if (drawChain) {
    topBadge =
      drawChain.phase === "reveal"
        ? `${drawChain.revealBookIndex + 1}/${drawChain.totalBooks}`
        : `${drawChain.progress.submitted}/${drawChain.progress.total}`;
    const assignment = drawChain.myAssignment;
    if (drawChain.phase === "draw_step" && assignment?.previousText) {
      topCenter = chainText(locale, assignment.previousText, assignment.previousLocalized);
    } else if (drawChain.phase === "reveal") {
      topCenter = t("games.drawChain.revealTitle");
    } else if (drawChain.phase === "gallery_vote") {
      topCenter = t("games.vote.title");
      topBadge = "";
    } else if (drawChain.phase === "game_over") {
      topBadge = "";
    } else {
      topCenter = t("games.drawChain.stepOf", {
        step: drawChain.stepNumber,
        total: drawChain.totalSteps,
      });
    }
  } else if (coDraw) {
    topCenter = defaultLocalizer.pick(coDraw.theme.title, locale);
    topBadge = `${liveStrokes.length}`;
  }

  // Contributor / active status for player strip
  const coAuthors = new Set<string>(coDraw?.contributorIds ?? []);
  if (coDraw) {
    for (const s of liveStrokes) {
      if (s.authorUserId) coAuthors.add(s.authorUserId);
    }
  }

  const showCanvasStage = Boolean(
    (drawGuess && (drawGuess.phase === "drawing" || drawGuess.phase === "round_reveal")) ||
      (drawChain &&
        (drawChain.phase === "draw_step" || drawChain.phase === "guess_step") &&
        drawChain.myAssignment &&
        !drawChain.myAssignment.submitted) ||
      coDraw
  );

  const stageStrokes =
    drawChain?.phase === "guess_step"
      ? (drawChain.myAssignment?.previousStrokes ?? [])
      : liveStrokes;

  const stageEditable = Boolean(
    drawGuess?.canDraw ||
      (drawChain?.phase === "draw_step" &&
        drawChain.myAssignment &&
        !drawChain.myAssignment.submitted) ||
      coDraw?.canDraw
  );

  return (
    <div
      className="dgt"
      data-game={game.kind}
      role="region"
      aria-label={t(GAME_TITLE_KEYS[game.kind])}
    >
      <div
        className="dgt-backdrop"
        style={{ backgroundImage: `url(${backdropUrl})` }}
        aria-hidden="true"
      />

      {/* Zone 1: Compact Top Bar */}
      <header className="dgt-bar">
        <div className="dgt-bar__left">
          <button
            type="button"
            className="dgt-iconbtn"
            aria-label={t("games.table.classic")}
            onClick={onClose}
          >
            <PartyIcon name="chevron-left" />
          </button>
          {remaining !== null ? (
            <span className="gt-timer party-mono" role="timer">
              {formatClock(remaining)}
            </span>
          ) : null}
        </div>
        <strong className="dgt-bar__title" title={topCenter}>
          {topCenter}
        </strong>
        <div className="dgt-bar__right">
          {topBadge ? <span className="dgt-score party-mono">{topBadge}</span> : null}
          <button
            type="button"
            className="dgt-iconbtn"
            aria-label={t("games.table.menu")}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
          >
            <PartyIcon name="menu" />
          </button>
        </div>
      </header>

      {/* Zone 2: Main Canvas or Compact Scrollable Stage */}
      <div className="dgt-stage">
        {showCanvasStage ? (
          <div className="dgt-canvas-shell">
            <DrawingCanvas
              locale={locale}
              strokes={stageStrokes}
              editable={stageEditable}
              onOp={stageEditable ? handleCanvasOp : undefined}
              toolbarLayout="compact"
              fitContainer
              ariaLabel={topCenter}
            />
            {drawGuess?.phase === "round_reveal" && drawGuess.revealedWord ? (
              <div className="dgt-reveal-ribbon" role="status">
                <strong>
                  {drawGuess.solvers.length > 0
                    ? t("games.drawGuess.roundSolved", {
                        name: drawGuess.solvers.map((s) => `${s.name} +${s.points}`).join(", "),
                        word: defaultLocalizer.pick(drawGuess.revealedWord, locale),
                      })
                    : t("games.drawGuess.roundTimeUp", {
                        word: defaultLocalizer.pick(drawGuess.revealedWord, locale),
                      })}
                </strong>
                <span className="dgt-reveal-langs">
                  {drawGuess.revealedWord.en} · {drawGuess.revealedWord["zh-CN"]} ·{" "}
                  {drawGuess.revealedWord.de} · {drawGuess.revealedWord.id}
                </span>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="dgt-scroll-stage">
            {drawGuess?.phase === "choosing" ? (
              <div className="dgt-summary-card">
                {drawGuess.wordChoices ? (
                  <WordChoices
                    locale={locale}
                    choices={drawGuess.wordChoices}
                    busy={busy}
                    onAct={onAct}
                  />
                ) : (
                  <p className="party-banner" role="status">
                    {t("games.drawGuess.isChoosing", { name: drawGuess.drawerName })}
                  </p>
                )}
              </div>
            ) : null}

            {(drawGuess?.phase === "gallery_vote" || drawChain?.phase === "gallery_vote") &&
            (drawGuess ?? drawChain)?.gallery ? (
              <div className="dgt-summary-card">
                <GalleryVote
                  locale={locale}
                  vote={(drawGuess ?? drawChain)!.gallery!}
                  busy={busy}
                  onAct={onAct}
                />
              </div>
            ) : null}

            {(drawGuess ?? drawChain)?.phase === "game_over" ? (
              <div className="dgt-summary-card">
                <DrawSummary
                  locale={locale}
                  roomCode={roomCode}
                  gameId={game.gameId}
                  play={(drawGuess ?? drawChain)!}
                />
              </div>
            ) : null}

            {drawChain &&
            drawChain.phase !== "gallery_vote" &&
            drawChain.phase !== "game_over" ? (
              <div className="dgt-summary-card">
                {drawChain.phase === "reveal" ? (
                  (() => {
                    const activeBook = drawChain.revealedBooks[drawChain.revealBookIndex];
                    if (!activeBook) return null;
                    return (
                      <>
                        <div className="party-row party-row--between">
                          <strong>
                            {t("games.drawChain.bookOf", {
                              current: activeBook.bookIndex + 1,
                              total: drawChain.totalBooks,
                            })}
                          </strong>
                          <span className="party-badge">
                            {t("games.drawChain.bookOwner", { name: activeBook.ownerName })}
                          </span>
                        </div>
                        <ChainStory
                          locale={locale}
                          play={drawChain}
                          bookIndex={activeBook.bookIndex}
                          entries={activeBook.entries}
                          busy={busy}
                          onAct={onAct}
                        />
                      </>
                    );
                  })()
                ) : drawChain.myAssignment?.submitted ? (
                  <p className="party-banner party-banner--success" role="status">
                    {t("games.drawChain.submittedWait")}
                  </p>
                ) : (
                  <p className="party-banner" role="status">
                    {t(`games.guide.draw_chain.${drawChain.phase}`)}
                  </p>
                )}
              </div>
            ) : null}
          </div>
        )}
      </div>

      {/* Zone 3: Horizontal Player Strip */}
      {/* Scrolls sideways with many players, so the keyboard must be able to reach it. */}
      <ul className="dgt-players" tabIndex={0} aria-label={t("games.playersTitle")}>
        {play.players.map((p, idx) => {
          const isMe = p.userId === userId;
          // Between turns and after the match nobody is "the artist".
          const isDrawer =
            drawGuess?.drawerUserId === p.userId &&
            drawGuess.phase !== "gallery_vote" &&
            drawGuess.phase !== "game_over";
          const isSolver =
            (drawGuess?.phase === "drawing" || drawGuess?.phase === "round_reveal") &&
            drawGuess.solvers.some((s) => s.userId === p.userId);
          const isContributor = coAuthors.has(p.userId);
          return (
            <li
              key={p.userId}
              className={`dgt-player ${isDrawer || isContributor ? "dgt-player--active" : ""} ${
                isMe ? "dgt-player--me" : ""
              }`}
            >
              <div className="dgt-player__avatar-wrap">
                <PlayerAvatar
                  className="dgt-player__avatar"
                  userId={p.userId}
                  name={p.name}
                  locale={locale}
                  color={`var(--color-seat-${(idx % SEAT_COLOR_COUNT) + 1})`}
                />
                {isDrawer ? (
                  <span className="dgt-player__badge">
                    <PartyIcon name="pencil" size={11} />
                  </span>
                ) : null}
                {isSolver ? (
                  <span className="dgt-player__badge">
                    <PartyIcon name="check" size={11} />
                  </span>
                ) : null}
                {!isDrawer && !isSolver && isContributor ? (
                  <span className="dgt-player__badge">
                    <PartyIcon name="pencil" size={11} />
                  </span>
                ) : null}
              </div>
              <span className="dgt-player__name">{p.name}</span>
              {drawGuess ? (
                <span className="dgt-player__score party-mono">
                  {drawGuess.scores[p.userId] ?? 0}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>

      {/* Zone 4: Compact Live Guess Feed (Draw & Guess) */}
      {drawGuess && (drawGuess.phase === "drawing" || drawGuess.phase === "round_reveal") ? (
        <>
          {drawGuess.wordShape && !drawGuess.secretWord ? (
            <WordShape locale={locale} shape={drawGuess.wordShape} />
          ) : null}
          <ul ref={feedRef} className="dgt-feed" aria-live="polite">
            {drawGuess.guesses.length === 0 ? (
              <li className="dgt-feed__empty">{t("games.drawGuess.guessesEmpty")}</li>
            ) : (
              <GuessFeed
                locale={locale}
                guesses={drawGuess.guesses.slice(-20)}
                className="dgt-feed__row"
              />
            )}
          </ul>
        </>
      ) : null}

      {/* Zone 5: Sticky Bottom Input / Action Bar */}
      <footer className="dgt-footer">
        {error || drawFailed ? (
          <p className="party-banner party-banner--error dgt-error" role="alert">
            {error ?? t("games.drawGuess.syncFailed")}
          </p>
        ) : null}
        {drawGuess?.canGuess && onAct ? (
          <form className="dgt-form" onSubmit={handleSubmitText}>
            <input
              type="text"
              className="party-input dgt-input"
              maxLength={100}
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder={t("games.drawGuess.guessPlaceholder")}
              aria-label={t("games.drawGuess.guessPlaceholder")}
              disabled={busy}
            />
            <button
              type="submit"
              className="party-btn party-btn--primary"
              disabled={busy || textInput.trim().length === 0}
            >
              {t("games.drawGuess.guessBtn")}
            </button>
          </form>
        ) : drawChain &&
          (drawChain.phase === "write_prompt" || drawChain.phase === "guess_step") &&
          drawChain.myAssignment &&
          !drawChain.myAssignment.submitted &&
          onAct ? (
          <form className="dgt-form" onSubmit={handleSubmitText}>
            <input
              type="text"
              className="party-input dgt-input"
              maxLength={120}
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder={t(
                drawChain.phase === "write_prompt"
                  ? "games.drawChain.promptPlaceholder"
                  : "games.drawChain.guessPlaceholder"
              )}
              aria-label={t(
                drawChain.phase === "write_prompt"
                  ? "games.drawChain.promptPlaceholder"
                  : "games.drawChain.guessPlaceholder"
              )}
              disabled={busy}
            />
            <button
              type="submit"
              className="party-btn party-btn--primary"
              disabled={busy || textInput.trim().length === 0}
            >
              {t("games.drawChain.submitTextBtn")}
            </button>
          </form>
        ) : drawChain?.phase === "draw_step" &&
          drawChain.myAssignment &&
          !drawChain.myAssignment.submitted &&
          onAct ? (
          <button
            type="button"
            className="party-btn party-btn--primary dgt-full-btn"
            disabled={busy}
            onClick={() => onAct({ type: "draw_chain_submit_drawing", strokes: liveStrokes })}
          >
            {t("games.drawChain.submitDrawingBtn")}
          </button>
        ) : coDraw?.phase === "creating" && canControl && onAdvance ? (
          <button
            type="button"
            className="party-btn party-btn--primary dgt-full-btn"
            disabled={busy}
            onClick={onAdvance}
          >
            {t("games.coDraw.finishBtn")}
          </button>
        ) : drawChain?.phase === "reveal" &&
          !drawChain.judging?.open &&
          canControl &&
          onAdvance ? (
          <button
            type="button"
            className="party-btn dgt-full-btn"
            disabled={busy}
            onClick={onAdvance}
          >
            {t("games.drawChain.endRevealBtn")}
          </button>
        ) : play.phase === "gallery_vote" && canControl && onAdvance ? (
          <button
            type="button"
            className="party-btn dgt-full-btn"
            disabled={busy}
            onClick={onAdvance}
          >
            {t("games.vote.closeBtn")}
          </button>
        ) : play.phase === "game_over" ? (
          <div className="dgt-row">
            {onOpenArtworks ? (
              <button
                type="button"
                className="party-btn party-btn--primary"
                onClick={() => {
                  onClose();
                  onOpenArtworks();
                }}
              >
                {t("games.drawGuess.openArtworksBtn")}
              </button>
            ) : null}
            {canControl && onPlayAgain ? (
              <button
                type="button"
                className="party-btn"
                disabled={busy}
                onClick={onPlayAgain}
              >
                {t("games.playAgainBtn")}
              </button>
            ) : null}
          </div>
        ) : (
          <p className="dgt-hint">
            {drawGuess?.canDraw
              ? t("games.guide.draw_guess.draw")
              : coDraw?.canDraw
                ? t("games.guide.co_draw.creating")
                : play.phase === "gallery_vote"
                  ? t("games.guide.gallery_vote")
                  : drawChain?.phase === "reveal"
                    ? t("games.guide.draw_chain.reveal")
                : drawGuess?.solvers.some((s) => s.userId === userId)
                  ? t("games.guide.draw_guess.solved")
                : t("games.guide.waitOthers")}
          </p>
        )}
      </footer>

      {menuOpen ? (
        <div
          className="gt-sheet"
          role="dialog"
          aria-modal="true"
          aria-label={t("games.table.menu")}
          onClick={(e) => {
            if (e.target === e.currentTarget) setMenuOpen(false);
          }}
        >
          <div className="gt-sheet__panel">
            <div className="gt-sheet__handle" aria-hidden="true" />
            <div className="gt-sheet__header">
              <h2 className="party-h2">{t("games.table.menu")}</h2>
              <button type="button" className="party-btn" onClick={() => setMenuOpen(false)}>
                {t("tutorial.close")}
              </button>
            </div>
            {menu}
          </div>
        </div>
      ) : null}
    </div>
  );
}
