/** What a finished drawing match leaves behind: scores, the vote and what happened. */
import { useCallback, useState } from "react";
import type { DrawChainView, DrawGuessView, LeaderboardEntry } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { AwardsCeremony } from "./AwardsCeremony";
import { Leaderboard } from "./CasualBoards";
import { ChainStory } from "./ChainStory";
import { DrawingCanvas } from "./DrawingCanvas";
import { KeepsakePanel } from "./KeepsakePanel";

/** The show runs once per match and device; a reload goes straight to the summary. */
function useFirstViewing(gameId: string): [boolean, (open: boolean) => void] {
  const key = `awards-seen:${gameId}`;
  const [open, setOpen] = useState(() => window.sessionStorage.getItem(key) === null);
  const change = useCallback(
    (next: boolean) => {
      if (!next) window.sessionStorage.setItem(key, "1");
      setOpen(next);
    },
    [key]
  );
  return [open, change];
}

export function DrawSummary({
  locale,
  roomCode,
  gameId,
  play,
  onOpenArtworks,
}: {
  locale: SupportedLocale;
  roomCode: string;
  gameId: string;
  play: DrawGuessView | DrawChainView;
  onOpenArtworks?: (() => void) | undefined;
}) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const [ceremony, setCeremony] = useFirstViewing(gameId);
  const closeCeremony = useCallback(() => setCeremony(false), [setCeremony]);
  const awards = play.awards;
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
      <h2 className="party-h2">
        {t(
          play.kind === "draw_guess"
            ? "games.drawGuess.gameOverTitle"
            : "games.drawChain.gameOverTitle"
        )}
      </h2>
      <div className="party-row">
        {awards ? (
          <button type="button" className="party-btn party-btn--primary" onClick={() => setCeremony(true)}>
            {t("games.awards.replay")}
          </button>
        ) : null}
        {onOpenArtworks ? (
          <button type="button" className="party-btn party-btn--primary" onClick={onOpenArtworks}>
            {t("games.drawGuess.openArtworksBtn")}
          </button>
        ) : null}
      </div>
      {awards && ceremony ? (
        <AwardsCeremony locale={locale} play={play} onClose={closeCeremony} />
      ) : null}

      {awards ? (
        <section className="party-card">
          <h2 className="party-h2">{t("games.awards.label")}</h2>
          <ul className="party-list">
            {awards.headline.map((award) => (
              <li key={award.id} className="party-list__item">
                <span>{t(`games.awards.headline.${award.id}`)}</span>
                <strong>{award.names.join(" · ")}</strong>
              </li>
            ))}
            {awards.titles.map((winner) => (
              <li key={winner.userId} className="party-list__item">
                <span>
                  <strong>{winner.name}</strong> · {t(`games.awards.title.${winner.title}`)}
                </span>
                <span className="party-badge party-mono">
                  {t("games.awards.value.guess_king", { count: awards.correct[winner.userId] ?? 0 })}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {awards ? <KeepsakePanel locale={locale} roomCode={roomCode} play={play} /> : null}

      {ranked.length > 0 ? <Leaderboard locale={locale} entries={ranked} /> : null}

      {gallery.length > 0 ? (
        <section className="party-card">
          <h2 className="party-h2">{t("games.vote.resultsTitle")}</h2>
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
              <h2 className="party-h2">
                {t("games.drawChain.bookOf", {
                  current: book.bookIndex + 1,
                  total: play.totalBooks,
                })}{" "}
                · {book.ownerName}
              </h2>
              <ChainStory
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
