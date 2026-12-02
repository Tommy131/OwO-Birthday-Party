/** What a finished drawing match leaves behind: scores, the vote and what happened. */
import type { DrawChainView, DrawGuessView, LeaderboardEntry } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { Leaderboard } from "./CasualBoards";
import { ChainPages } from "./DrawShared";
import { DrawingCanvas } from "./DrawingCanvas";

export function DrawSummary({
  locale,
  play,
  onOpenArtworks,
}: {
  locale: SupportedLocale;
  play: DrawGuessView | DrawChainView;
  onOpenArtworks?: (() => void) | undefined;
}) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const ranked: LeaderboardEntry[] =
    play.kind === "draw_guess"
      ? play.players
          .map((p) => ({ userId: p.userId, name: p.name, score: play.scores[p.userId] ?? 0 }))
          .sort((a, b) => b.score - a.score)
      : [];
  const gallery = [...(play.gallery?.entries ?? [])].sort(
    (a, b) => (b.votes ?? 0) - (a.votes ?? 0)
  );

  return (
    <div className="draw-summary">
      <h3 className="party-h2">
        {t(
          play.kind === "draw_guess"
            ? "games.drawGuess.gameOverTitle"
            : "games.drawChain.gameOverTitle"
        )}
      </h3>
      {onOpenArtworks ? (
        <div className="party-row">
          <button type="button" className="party-btn party-btn--primary" onClick={onOpenArtworks}>
            {t("games.drawGuess.openArtworksBtn")}
          </button>
        </div>
      ) : null}

      {ranked.length > 0 ? <Leaderboard locale={locale} entries={ranked} /> : null}

      {gallery.length > 0 ? (
        <section className="party-card">
          <h3 className="party-h2">{t("games.vote.resultsTitle")}</h3>
          <ul className="draw-vote__grid">
            {gallery.map((entry) => (
              <li key={entry.id} className="draw-vote__card">
                <DrawingCanvas
                  locale={locale}
                  strokes={entry.strokes}
                  editable={false}
                  compact
                  ariaLabel={t("games.drawGuess.canvasAria", { name: entry.artistName ?? "" })}
                />
                <p className="draw-vote__prompt">
                  <strong>{entry.artistName}</strong> ·{" "}
                  {entry.prompt
                    ? defaultLocalizer.pick(entry.prompt, locale)
                    : entry.promptText}
                </p>
                <span className="party-badge party-mono">
                  {t("games.vote.count", { count: entry.votes ?? 0 })}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {play.kind === "draw_guess" ? (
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
              <span className={`party-badge ${item.solvers.length > 0 ? "party-badge--ok" : ""}`}>
                {item.solvers.length > 0
                  ? t("games.drawGuess.solvedBadge", {
                      name: item.solvers.map((s) => s.name).join(", "),
                    })
                  : t("games.drawGuess.unsolvedBadge")}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="draw-chain-books-grid">
          {play.revealedBooks.map((book) => (
            <article key={book.bookIndex} className="party-card draw-chain-book">
              <h3 className="party-h2">
                {t("games.drawChain.bookOf", {
                  current: book.bookIndex + 1,
                  total: play.totalBooks,
                })}{" "}
                · {book.ownerName}
              </h3>
              <ChainPages
                locale={locale}
                play={play}
                bookIndex={book.bookIndex}
                entries={book.entries}
              />
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
