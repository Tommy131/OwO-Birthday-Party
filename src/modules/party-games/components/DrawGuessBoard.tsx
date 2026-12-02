import { useEffect, useState, type FormEvent } from "react";
import { applyCanvasOp, type CanvasOp, type DrawingStroke } from "@domain/drawing";
import type { DrawGuessView, GameAction } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { apiSend } from "@app/apiClient";
import type { RoomBus } from "@app/useLiveRoom";
import { defaultLocalizer } from "@core/i18n/localizer";
import { DrawingCanvas } from "./DrawingCanvas";

interface DrawGuessBoardProps {
  locale: SupportedLocale;
  roomCode: string;
  gameId: string;
  bus: RoomBus;
  play: DrawGuessView;
  busy: boolean;
  onAct?: ((action: GameAction) => void) | undefined;
  onOpenArtworks?: (() => void) | undefined;
}

export function DrawGuessBoard({
  locale,
  roomCode,
  gameId,
  bus,
  play,
  busy,
  onAct,
  onOpenArtworks,
}: DrawGuessBoardProps) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const [liveStrokes, setLiveStrokes] = useState<DrawingStroke[]>(play.strokes);
  const [guessText, setGuessText] = useState("");

  useEffect(() => {
    setLiveStrokes(play.strokes);
  }, [play.strokes, play.round, play.phase]);

  useEffect(
    () =>
      bus.subscribe((frame) => {
        if (frame.type !== "game.canvas.updated") return;
        const payload = frame.payload as {
          gameId?: string;
          round?: number;
          op?: CanvasOp;
        };
        if (payload.gameId !== gameId || payload.round !== play.round || !payload.op) {
          return;
        }
        setLiveStrokes((prev) => applyCanvasOp(prev, payload.op!));
      }),
    [bus, gameId, play.round]
  );

  const handleCanvasOp = (op: CanvasOp) => {
    setLiveStrokes((prev) => applyCanvasOp(prev, op));
    void apiSend(`/api/rooms/${encodeURIComponent(roomCode)}/game/draw`, "POST", {
      op,
      gameId,
    });
  };

  const handleGuessSubmit = (evt: FormEvent) => {
    evt.preventDefault();
    const text = guessText.trim();
    if (!text || !onAct) return;
    onAct({ type: "draw_guess_submit", text });
    setGuessText("");
  };

  if (play.phase === "game_over") {
    return (
      <section className="party-card party-card--highlight draw-guess-summary">
        <div className="party-row party-row--between">
          <h3 className="party-h2">{t("games.drawGuess.gameOverTitle")}</h3>
          <span className="party-badge party-badge--ok party-mono">
            {t("games.drawGuess.teamScore", {
              score: play.teamScore,
              total: play.totalRounds,
            })}
          </span>
        </div>
        <p className="party-muted">{t("games.drawGuess.gameOverHint")}</p>
        <ul className="party-list">
          {play.history.map((item) => (
            <li key={item.round} className="party-list__item">
              <div>
                <strong>
                  #{item.round} · {defaultLocalizer.pick(item.word, locale)}
                </strong>
                <p className="party-muted">
                  {t("games.drawGuess.drawnBy", { name: item.drawerName })}
                </p>
              </div>
              <span className={`party-badge ${item.solved ? "party-badge--ok" : ""}`}>
                {item.solved && item.guessedByName
                  ? t("games.drawGuess.solvedBadge", { name: item.guessedByName })
                  : t("games.drawGuess.unsolvedBadge")}
              </span>
            </li>
          ))}
        </ul>
        {onOpenArtworks ? (
          <div className="party-row">
            <button
              type="button"
              className="party-btn party-btn--primary"
              onClick={onOpenArtworks}
            >
              {t("games.drawGuess.openArtworksBtn")}
            </button>
          </div>
        ) : null}
      </section>
    );
  }

  return (
    <div className="draw-guess-layout">
      <section className="party-card draw-guess-main">
        <div className="party-row party-row--between draw-guess-meta">
          <div className="party-row">
            <span className="party-badge party-mono">
              {t("games.drawGuess.roundOf", { round: play.round, total: play.totalRounds })}
            </span>
            <span className="party-badge party-badge--ok party-mono">
              {t("games.drawGuess.teamScore", {
                score: play.teamScore,
                total: play.totalRounds,
              })}
            </span>
            <span className="party-badge">
              {t("games.drawGuess.category", {
                category: defaultLocalizer.pick(play.category, locale),
              })}
            </span>
          </div>
          <span className="party-muted">
            {t("games.drawGuess.drawerLabel", { name: play.drawerName })}
          </span>
        </div>

        {play.phase === "drawing" && play.secretWord ? (
          <p className="party-banner party-banner--success draw-guess-word" role="status">
            {play.canDraw
              ? t("games.drawGuess.drawPrompt", {
                  word: defaultLocalizer.pick(play.secretWord, locale),
                })
              : t("games.drawGuess.godWord", {
                  word: defaultLocalizer.pick(play.secretWord, locale),
                })}
          </p>
        ) : null}

        {play.phase === "round_reveal" && play.revealedWord ? (
          <div
            className={`party-banner ${play.solvedBy ? "party-banner--success" : ""} draw-guess-reveal`}
            role="status"
          >
            <strong>
              {play.solvedBy
                ? t("games.drawGuess.roundSolved", {
                    name: play.solvedBy.name,
                    word: defaultLocalizer.pick(play.revealedWord, locale),
                  })
                : t("games.drawGuess.roundTimeUp", {
                    word: defaultLocalizer.pick(play.revealedWord, locale),
                  })}
            </strong>
            <div className="draw-guess-multilang">
              <span>EN: {play.revealedWord.en}</span>
              <span>中文: {play.revealedWord["zh-CN"]}</span>
              <span>DE: {play.revealedWord.de}</span>
              <span>ID: {play.revealedWord.id}</span>
            </div>
          </div>
        ) : null}

        <DrawingCanvas
          locale={locale}
          strokes={liveStrokes}
          editable={play.canDraw}
          onOp={play.canDraw ? handleCanvasOp : undefined}
          ariaLabel={t("games.drawGuess.canvasAria", { name: play.drawerName })}
        />

        {play.canGuess && onAct ? (
          <form className="draw-guess-form" onSubmit={handleGuessSubmit}>
            <input
              type="text"
              className="party-input"
              maxLength={100}
              value={guessText}
              onChange={(e) => setGuessText(e.target.value)}
              placeholder={t("games.drawGuess.guessPlaceholder")}
              aria-label={t("games.drawGuess.guessPlaceholder")}
              disabled={busy}
            />
            <button
              type="submit"
              className="party-btn party-btn--primary"
              disabled={busy || guessText.trim().length === 0}
            >
              {t("games.drawGuess.guessBtn")}
            </button>
          </form>
        ) : null}
      </section>

      <aside className="party-card draw-guess-feed">
        <h3 className="party-h2">{t("games.drawGuess.guessesTitle")}</h3>
        {play.guesses.length === 0 ? (
          <p className="party-muted">{t("games.drawGuess.guessesEmpty")}</p>
        ) : (
          <ul className="party-list" aria-live="polite">
            {[...play.guesses].reverse().map((g) => (
              <li
                key={g.id}
                className={`party-list__item ${g.correct ? "draw-guess-item--correct" : ""}`}
              >
                <span>
                  <strong>{g.name}</strong>: {g.text}
                </span>
                {g.correct ? <span className="party-badge party-badge--ok">✓</span> : null}
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  );
}
