import { useEffect, useState, type FormEvent } from "react";
import { useCountdown } from "@core/ui/useCountdown";
import type { DrawChainView, GameAction } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { DrawingCanvas } from "./DrawingCanvas";
import { ChainStory } from "./ChainStory";
import { chainText, GalleryVote } from "./DrawShared";
import { DrawSummary } from "./DrawSummary";
import { useAutoSubmitText } from "./useAutoSubmitText";
import { NO_STROKES, useLiveStrokes } from "./useLiveStrokes";

interface DrawChainBoardProps {
  locale: SupportedLocale;
  roomCode: string;
  gameId: string;
  play: DrawChainView;
  busy: boolean;
  /** When the running step ends, so half-typed text is still handed in. */
  timerEndsAt?: string | null | undefined;
  onAct?: ((action: GameAction) => void) | undefined;
  onOpenArtworks?: (() => void) | undefined;
}

export function DrawChainBoard({
  locale,
  roomCode,
  gameId,
  play,
  busy,
  timerEndsAt = null,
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

  useAutoSubmitText(
    useCountdown(timerEndsAt),
    textInput,
    syncKey,
    onAct &&
      assignment &&
      !assignment.submitted &&
      (play.phase === "write_prompt" || play.phase === "guess_step")
      ? (text) => onAct({ type: "draw_chain_submit_text", text })
      : undefined
  );

  const handleTextSubmit = (evt: FormEvent) => {
    evt.preventDefault();
    const clean = textInput.trim();
    if (!clean || !onAct) return;
    onAct({ type: "draw_chain_submit_text", text: clean });
    setTextInput("");
  };

  if (play.phase === "reveal") {
    const activeBook = play.revealedBooks[play.revealBookIndex] ?? null;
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
          <article className="party-card draw-chain-book">
            <span className="party-badge party-mono">
              {t("games.drawChain.bookOwner", { name: activeBook.ownerName })}
            </span>
            <ChainStory
              locale={locale}
              play={play}
              bookIndex={activeBook.bookIndex}
              entries={activeBook.entries}
              busy={busy}
              onAct={onAct}
            />
          </article>
        ) : null}
      </div>
    );
  }

  if (play.phase === "gallery_vote" && play.gallery) {
    return (
      <section className="party-card">
        <GalleryVote locale={locale} vote={play.gallery} busy={busy} onAct={onAct} />
      </section>
    );
  }

  if (play.phase === "game_over") {
    return <DrawSummary locale={locale} roomCode={roomCode} gameId={gameId} play={play} onOpenArtworks={onOpenArtworks} />;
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
            {t("games.drawChain.drawThis", {
              text: chainText(locale, assignment.previousText, assignment.previousLocalized),
            })}
          </p>
          {assignment.previousTranslated &&
          chainText(locale, assignment.previousText, assignment.previousLocalized) !==
            assignment.previousText ? (
            <p className="party-muted">
              {t("games.drawChain.original", { text: assignment.previousText ?? "" })}
            </p>
          ) : null}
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
