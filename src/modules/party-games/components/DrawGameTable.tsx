/**
 * Full-viewport single-screen stage for Draw & Guess, Draw Chain, and Co-Draw on narrow mobile
 * viewports: fits top bar, live canvas, player strip, feed, and input inside 100dvh with no
 * outer scrolling.
 */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  applyCanvasOp,
  CO_DRAW_MAX_STROKES,
  type CanvasOp,
  type DrawingStroke,
} from "@domain/drawing";
import type {
  CoDrawView,
  DrawChainView,
  DrawGuessView,
  GameAction,
  GameView,
} from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { apiSend } from "@app/apiClient";
import type { RoomBus } from "@app/useLiveRoom";
import { defaultLocalizer } from "@core/i18n/localizer";
import { formatClock, useCountdown } from "@core/ui/useCountdown";
import {
  GAME_BACKGROUNDS,
  resolveBackdropForState,
} from "@modules/party-games/domain/gameAssets";
import { GAME_TITLE_KEYS } from "@modules/party-games/domain/gameText";
import { DrawingCanvas } from "./DrawingCanvas";
import { PlayerAvatar } from "./PlayerAvatar";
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
  onAct?: ((action: GameAction) => void) | undefined;
  onAdvance?: (() => void) | undefined;
  onOpenArtworks?: (() => void) | undefined;
  onPlayAgain?: (() => void) | undefined;
  menu: ReactNode;
  onClose: () => void;
}

const SEAT_COLORS = [
  "#c2185b",
  "#6a1b9a",
  "#1565c0",
  "#00796b",
  "#ef6c00",
  "#455a64",
  "#ad1457",
  "#2e7d32",
];

function tagLocalOp(op: CanvasOp, userId: string): CanvasOp {
  if (op.op === "upsert_stroke") {
    return { op: "upsert_stroke", stroke: { ...op.stroke, authorUserId: userId } };
  }
  return { op: op.op, authorUserId: userId };
}

export function DrawGameTable({
  locale,
  userId,
  roomCode,
  bus,
  game,
  play,
  busy,
  canControl,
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

  const initialStrokes = drawGuess
    ? drawGuess.strokes
    : coDraw
      ? coDraw.strokes
      : drawChain?.myAssignment?.myStrokes ?? [];
  const [liveStrokes, setLiveStrokes] = useState<DrawingStroke[]>(initialStrokes);

  const syncKey = drawGuess
    ? `dg:${drawGuess.round}:${drawGuess.phase}`
    : drawChain
      ? `dc:${drawChain.stepNumber}:${drawChain.phase}:${drawChain.myAssignment?.bookIndex ?? -1}`
      : `cd:${coDraw?.phase ?? ""}`;

  useEffect(() => {
    setTextInput("");
  }, [syncKey]);

  useEffect(() => {
    setLiveStrokes(initialStrokes);
  }, [initialStrokes]);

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
    if (!drawGuess && !coDraw) return;
    return bus.subscribe((frame) => {
      if (frame.type !== "game.canvas.updated") return;
      const payload = frame.payload as { gameId?: string; round?: number; op?: CanvasOp };
      if (payload.gameId !== game.gameId || !payload.op) return;
      if (drawGuess && payload.round !== drawGuess.round) return;
      const maxStrokes = coDraw ? CO_DRAW_MAX_STROKES : undefined;
      setLiveStrokes((prev) => applyCanvasOp(prev, payload.op!, maxStrokes));
    });
  }, [bus, game.gameId, drawGuess, coDraw]);

  useEffect(() => {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, [drawGuess?.guesses.length]);

  const handleCanvasOp = (op: CanvasOp) => {
    const applied = coDraw && userId ? tagLocalOp(op, userId) : op;
    const maxStrokes = coDraw ? CO_DRAW_MAX_STROKES : undefined;
    setLiveStrokes((prev) => applyCanvasOp(prev, applied, maxStrokes));
    void apiSend(`/api/rooms/${encodeURIComponent(roomCode)}/game/draw`, "POST", {
      op,
      gameId: game.gameId,
    });
  };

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
    topBadge = `${drawGuess.teamScore}/${drawGuess.totalRounds}`;
    if (drawGuess.phase === "drawing") {
      topCenter = drawGuess.secretWord
        ? `🎨 ${defaultLocalizer.pick(drawGuess.secretWord, locale)}`
        : `${defaultLocalizer.pick(drawGuess.category, locale)} · R${drawGuess.round}/${drawGuess.totalRounds}`;
    } else if (drawGuess.phase === "round_reveal" && drawGuess.revealedWord) {
      topCenter = drawGuess.solvedBy
        ? `✓ ${defaultLocalizer.pick(drawGuess.revealedWord, locale)}`
        : `⏱ ${defaultLocalizer.pick(drawGuess.revealedWord, locale)}`;
    }
  } else if (drawChain) {
    topBadge =
      drawChain.phase === "reveal"
        ? `${drawChain.revealBookIndex + 1}/${drawChain.totalBooks}`
        : `${drawChain.progress.submitted}/${drawChain.progress.total}`;
    if (drawChain.phase === "draw_step" && drawChain.myAssignment?.previousText) {
      topCenter = `🎨 ${drawChain.myAssignment.previousText}`;
    } else if (drawChain.phase === "reveal") {
      topCenter = t("games.drawChain.revealTitle");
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
    (drawGuess && drawGuess.phase !== "game_over") ||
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
            ←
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
            ☰
          </button>
        </div>
      </header>

      {/* Zone 2: Main Canvas or Compact Scrollable Stage */}
      <main className="dgt-stage">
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
                  {drawGuess.solvedBy
                    ? t("games.drawGuess.roundSolved", {
                        name: drawGuess.solvedBy.name,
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
            {drawGuess?.phase === "game_over" ? (
              <div className="dgt-summary-card">
                <h3>{t("games.drawGuess.gameOverTitle")}</h3>
                <p className="party-muted">
                  {t("games.drawGuess.teamScore", {
                    score: drawGuess.teamScore,
                    total: drawGuess.totalRounds,
                  })}
                </p>
                <ul className="dgt-history-list">
                  {drawGuess.history.map((item) => (
                    <li key={item.round} className="dgt-history-item">
                      <span>
                        #{item.round} {defaultLocalizer.pick(item.word, locale)} ({item.drawerName})
                      </span>
                      <span>
                        {item.solved && item.guessedByName
                          ? `✓ ${item.guessedByName}`
                          : t("games.drawGuess.unsolvedBadge")}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {drawChain ? (
              <div className="dgt-summary-card">
                {drawChain.phase === "reveal" ? (
                  (() => {
                    const activeBook =
                      drawChain.revealedBooks[drawChain.revealBookIndex] ??
                      drawChain.revealedBooks[0];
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
                        <ol className="draw-chain-timeline">
                          {activeBook.entries.map((entry) => (
                            <li key={`${activeBook.bookIndex}-${entry.step}`} className="draw-chain-entry">
                              <div className="party-row party-row--between">
                                <span className="party-badge party-mono">
                                  {t("games.drawChain.stepTag", { step: entry.step })}
                                </span>
                                <strong>{entry.authorName}</strong>
                              </div>
                              {entry.kind === "text" ? (
                                <p className="draw-chain-entry__text">{entry.text}</p>
                              ) : (
                                <DrawingCanvas
                                  locale={locale}
                                  strokes={entry.strokes}
                                  editable={false}
                                  compact
                                  ariaLabel={entry.authorName}
                                />
                              )}
                            </li>
                          ))}
                        </ol>
                      </>
                    );
                  })()
                ) : drawChain.phase === "game_over" ? (
                  <>
                    <h3>{t("games.drawChain.gameOverTitle")}</h3>
                    {drawChain.revealedBooks.map((book) => (
                      <div key={book.bookIndex} className="dgt-chain-mini">
                        <strong>
                          {t("games.drawChain.bookOf", {
                            current: book.bookIndex + 1,
                            total: drawChain.totalBooks,
                          })}{" "}
                          · {book.ownerName}
                        </strong>
                        <ol className="draw-chain-timeline">
                          {book.entries.map((entry) => (
                            <li key={`${book.bookIndex}-${entry.step}`} className="draw-chain-entry">
                              <span>
                                #{entry.step} {entry.authorName}:{" "}
                                {entry.kind === "text" ? entry.text : "🎨"}
                              </span>
                              {entry.kind === "drawing" ? (
                                <DrawingCanvas
                                  locale={locale}
                                  strokes={entry.strokes}
                                  editable={false}
                                  compact
                                  ariaLabel={entry.authorName}
                                />
                              ) : null}
                            </li>
                          ))}
                        </ol>
                      </div>
                    ))}
                  </>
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
      </main>

      {/* Zone 3: Horizontal Player Strip */}
      <ul className="dgt-players" aria-label={t("games.playersTitle")}>
        {play.players.map((p, idx) => {
          const isMe = p.userId === userId;
          const isDrawer = drawGuess?.drawerUserId === p.userId;
          const isSolver = drawGuess?.solvedBy?.userId === p.userId;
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
                  color={SEAT_COLORS[idx % SEAT_COLORS.length]}
                />
                {isDrawer ? <span className="dgt-player__badge">✏️</span> : null}
                {isSolver ? <span className="dgt-player__badge">✓</span> : null}
                {!isDrawer && !isSolver && isContributor ? (
                  <span className="dgt-player__badge">🎨</span>
                ) : null}
              </div>
              <span className="dgt-player__name">{p.name}</span>
            </li>
          );
        })}
      </ul>

      {/* Zone 4: Compact Live Guess Feed (Draw & Guess) */}
      {drawGuess && drawGuess.phase !== "game_over" ? (
        <ul ref={feedRef} className="dgt-feed" aria-live="polite">
          {drawGuess.guesses.length === 0 ? (
            <li className="dgt-feed__empty">{t("games.drawGuess.guessesEmpty")}</li>
          ) : (
            drawGuess.guesses.slice(-12).map((g) => (
              <li
                key={g.id}
                className={`dgt-feed__row ${g.correct ? "dgt-feed__row--correct" : ""}`}
              >
                <strong>{g.name}:</strong> {g.text} {g.correct ? "✓" : ""}
              </li>
            ))
          )}
        </ul>
      ) : null}

      {/* Zone 5: Sticky Bottom Input / Action Bar */}
      <footer className="dgt-footer">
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
        ) : drawChain?.phase === "reveal" && canControl && onAdvance ? (
          <button
            type="button"
            className="party-btn party-btn--primary dgt-full-btn"
            disabled={busy}
            onClick={onAdvance}
          >
            {t(
              drawChain.revealBookIndex + 1 >= drawChain.totalBooks
                ? "games.drawChain.finishRevealBtn"
                : "games.drawChain.nextBookBtn"
            )}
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
