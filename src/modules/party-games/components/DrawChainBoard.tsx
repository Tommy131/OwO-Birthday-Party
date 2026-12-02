import { useEffect, useState, type FormEvent } from "react";
import type { DrawChainBookView, DrawChainView, GameAction } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { DrawingCanvas } from "./DrawingCanvas";
import { NO_STROKES, useLiveStrokes } from "./useLiveStrokes";

interface DrawChainBoardProps {
  locale: SupportedLocale;
  roomCode: string;
  gameId: string;
  play: DrawChainView;
  busy: boolean;
  onAct?: ((action: GameAction) => void) | undefined;
  onOpenArtworks?: (() => void) | undefined;
}

function BookTimeline({
  locale,
  book,
  titleLabel,
}: {
  locale: SupportedLocale;
  book: DrawChainBookView;
  titleLabel: string;
}) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);

  return (
    <article className="party-card draw-chain-book">
      <div className="party-row party-row--between">
        <h3 className="party-h2">{titleLabel}</h3>
        <span className="party-badge party-mono">
          {t("games.drawChain.bookOwner", { name: book.ownerName })}
        </span>
      </div>
      <ol className="draw-chain-timeline">
        {book.entries.map((entry) => (
          <li key={`${book.bookIndex}-${entry.step}`} className="draw-chain-entry">
            <div className="party-row party-row--between">
              <span className="party-badge party-mono">
                {t("games.drawChain.stepTag", { step: entry.step })}
              </span>
              <strong>{entry.authorName}</strong>
            </div>
            {entry.kind === "text" ? (
              <p className="party-banner draw-chain-entry__text">{entry.text}</p>
            ) : (
              <DrawingCanvas
                locale={locale}
                strokes={entry.strokes}
                editable={false}
                compact
                ariaLabel={t("games.drawGuess.canvasAria", { name: entry.authorName })}
              />
            )}
          </li>
        ))}
      </ol>
    </article>
  );
}

export function DrawChainBoard({
  locale,
  roomCode,
  gameId,
  play,
  busy,
  onAct,
  onOpenArtworks,
}: DrawChainBoardProps) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const assignment = play.myAssignment;
  const [textInput, setTextInput] = useState("");
  const syncKey = `${play.stepNumber}:${play.phase}:${assignment?.bookIndex ?? -1}`;
  const {
    strokes,
    applyOp: handleCanvasOp,
    failed: drawFailed,
  } = useLiveStrokes({
    roomCode,
    gameId,
    userId: "",
    role: "owner",
    serverStrokes: assignment?.myStrokes ?? NO_STROKES,
    syncKey,
  });

  useEffect(() => {
    setTextInput("");
  }, [syncKey]);

  const handleTextSubmit = (evt: FormEvent) => {
    evt.preventDefault();
    const clean = textInput.trim();
    if (!clean || !onAct) return;
    onAct({ type: "draw_chain_submit_text", text: clean });
    setTextInput("");
  };

  if (play.phase === "reveal") {
    const activeBook = play.revealedBooks[play.revealBookIndex] ?? play.revealedBooks[0] ?? null;
    return (
      <div className="draw-chain-layout">
        <section className="party-card party-card--highlight">
          <div className="party-row party-row--between">
            <h3 className="party-h2">{t("games.drawChain.revealTitle")}</h3>
            <span className="party-badge party-mono">
              {t("games.drawChain.bookOf", {
                current: play.revealBookIndex + 1,
                total: play.totalBooks,
              })}
            </span>
          </div>
          <p className="party-muted">{t("games.drawChain.revealHint")}</p>
        </section>
        {activeBook ? (
          <BookTimeline
            locale={locale}
            book={activeBook}
            titleLabel={t("games.drawChain.bookOf", {
              current: activeBook.bookIndex + 1,
              total: play.totalBooks,
            })}
          />
        ) : null}
      </div>
    );
  }

  if (play.phase === "game_over") {
    return (
      <div className="draw-chain-layout">
        <section className="party-card party-card--highlight">
          <div className="party-row party-row--between">
            <h3 className="party-h2">{t("games.drawChain.gameOverTitle")}</h3>
            {onOpenArtworks ? (
              <button
                type="button"
                className="party-btn party-btn--primary"
                onClick={onOpenArtworks}
              >
                {t("games.drawGuess.openArtworksBtn")}
              </button>
            ) : null}
          </div>
          <p className="party-muted">{t("games.drawChain.gameOverHint")}</p>
        </section>
        <div className="draw-chain-books-grid">
          {play.revealedBooks.map((book) => (
            <BookTimeline
              key={book.bookIndex}
              locale={locale}
              book={book}
              titleLabel={t("games.drawChain.bookOf", {
                current: book.bookIndex + 1,
                total: play.totalBooks,
              })}
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <section className="party-card draw-chain-layout">
      <div className="party-row party-row--between">
        <span className="party-badge party-mono">
          {t("games.drawChain.stepOf", { step: play.stepNumber, total: play.totalSteps })}
        </span>
        <span className="party-badge party-badge--ok party-mono">
          {t("games.drawChain.progress", play.progress)}
        </span>
      </div>

      {!assignment ? (
        <p className="party-banner" role="status">
          {t(`games.drawChain.audience.${play.phase}`, play.progress)}
        </p>
      ) : assignment.submitted ? (
        <div className="party-banner party-banner--success" role="status">
          <strong>{t("games.drawChain.submittedWait")}</strong>
          {assignment.myText ? <p>{assignment.myText}</p> : null}
        </div>
      ) : play.phase === "write_prompt" ? (
        <form className="draw-guess-form" onSubmit={handleTextSubmit}>
          <input
            type="text"
            className="party-input"
            maxLength={120}
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            placeholder={t("games.drawChain.promptPlaceholder")}
            aria-label={t("games.drawChain.promptPlaceholder")}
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
      ) : play.phase === "draw_step" ? (
        <div className="draw-chain-step">
          <p className="party-banner party-banner--success draw-guess-word" role="status">
            {t("games.drawChain.drawThis", { text: assignment.previousText ?? "" })}
          </p>
          {drawFailed ? (
            <p className="party-banner party-banner--error" role="alert">
              {t("games.drawGuess.syncFailed")}
            </p>
          ) : null}
          <DrawingCanvas
            locale={locale}
            strokes={strokes}
            editable={true}
            onOp={handleCanvasOp}
            ariaLabel={t("games.drawChain.canvasAria")}
          />
          <div className="party-row">
            <button
              type="button"
              className="party-btn party-btn--primary"
              disabled={busy || !onAct}
              onClick={() => onAct?.({ type: "draw_chain_submit_drawing", strokes })}
            >
              {t("games.drawChain.submitDrawingBtn")}
            </button>
          </div>
        </div>
      ) : (
        <div className="draw-chain-step">
          {assignment.previousStrokes ? (
            <DrawingCanvas
              locale={locale}
              strokes={assignment.previousStrokes}
              editable={false}
              ariaLabel={t("games.drawChain.canvasAria")}
            />
          ) : null}
          <form className="draw-guess-form" onSubmit={handleTextSubmit}>
            <input
              type="text"
              className="party-input"
              maxLength={120}
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder={t("games.drawChain.guessPlaceholder")}
              aria-label={t("games.drawChain.guessPlaceholder")}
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
        </div>
      )}
    </section>
  );
}
