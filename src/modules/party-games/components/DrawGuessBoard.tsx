import { useState, type FormEvent } from "react";
import type { DrawGuessView, GameAction } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import type { RoomBus } from "@app/useLiveRoom";
import { defaultLocalizer } from "@core/i18n/localizer";
import { DrawingCanvas } from "./DrawingCanvas";
import { GalleryVote, GuessFeed, WordChoices, WordShape } from "./DrawShared";
import { DrawSummary } from "./DrawSummary";
import { useLiveStrokes } from "./useLiveStrokes";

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
  const [guessText, setGuessText] = useState("");
  const {
    strokes: liveStrokes,
    applyOp: handleCanvasOp,
    failed: drawFailed,
  } = useLiveStrokes({
    roomCode,
    gameId,
    userId: "",
    role: play.canDraw ? "owner" : "viewer",
    serverStrokes: play.strokes,
    syncKey: `${play.round}:${play.phase}`,
    bus,
    round: play.round,
  });

  const handleGuessSubmit = (evt: FormEvent) => {
    evt.preventDefault();
    const text = guessText.trim();
    if (!text || !onAct) return;
    onAct({ type: "draw_guess_submit", text });
    setGuessText("");
  };

  if (play.phase === "game_over") {
    return <DrawSummary locale={locale} roomCode={roomCode} gameId={gameId} play={play} onOpenArtworks={onOpenArtworks} />;
  }
  if (play.phase === "gallery_vote" && play.gallery) {
    return (
      <section className="party-card">
        <GalleryVote locale={locale} vote={play.gallery} busy={busy} onAct={onAct} />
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
            {play.category ? (
              <span className="party-badge">
                {t("games.drawGuess.category", {
                  category: defaultLocalizer.pick(play.category, locale),
                })}
              </span>
            ) : null}
          </div>
          <span className="party-muted">
            {t("games.drawGuess.drawerLabel", { name: play.drawerName })}
          </span>
        </div>

        {play.phase === "choosing" ? (
          play.wordChoices ? (
            <WordChoices locale={locale} choices={play.wordChoices} busy={busy} onAct={onAct} />
          ) : (
            <p className="party-banner" role="status">
              {t("games.drawGuess.isChoosing", { name: play.drawerName })}
            </p>
          )
        ) : null}

        {play.phase === "drawing" && play.secretWord ? (
          <p className="party-banner party-banner--success draw-guess-word" role="status">
            {t(play.canDraw ? "games.drawGuess.drawPrompt" : "games.drawGuess.godWord", {
              word: defaultLocalizer.pick(play.secretWord, locale),
            })}
          </p>
        ) : play.wordShape ? (
          <WordShape locale={locale} shape={play.wordShape} />
        ) : null}

        {play.phase === "round_reveal" && play.revealedWord ? (
          <div
            className={`party-banner ${play.solvers.length > 0 ? "party-banner--success" : ""} draw-guess-reveal`}
            role="status"
          >
            <strong>
              {play.solvers.length > 0
                ? t("games.drawGuess.roundSolved", {
                    name: play.solvers.map((s) => `${s.name} +${s.points}`).join(", "),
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

        {drawFailed ? (
          <p className="party-banner party-banner--error" role="alert">
            {t("games.drawGuess.syncFailed")}
          </p>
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
        <h3 className="party-h2">{t("games.leaderboard")}</h3>
        <ol className="draw-scores">
          {[...play.players]
            .sort((a, b) => (play.scores[b.userId] ?? 0) - (play.scores[a.userId] ?? 0))
            .map((p) => (
              <li key={p.userId}>
                <span>
                  {p.name}
                  {play.solvers.some((s) => s.userId === p.userId) ? " ✓" : ""}
                </span>
                <span className="party-mono">{play.scores[p.userId] ?? 0}</span>
              </li>
            ))}
        </ol>
        <h3 className="party-h2">{t("games.drawGuess.guessesTitle")}</h3>
        {play.guesses.length === 0 ? (
          <p className="party-muted">{t("games.drawGuess.guessesEmpty")}</p>
        ) : (
          <ul className="party-list" aria-live="polite">
            <GuessFeed
              locale={locale}
              guesses={[...play.guesses].reverse()}
              className="party-list__item"
            />
          </ul>
        )}
      </aside>
    </div>
  );
}
