/** Pieces of the drawing games that the phone table, the page and the TV all show. */
import type {
  DrawChainEntry,
  DrawChainView,
  DrawGuessView,
  GalleryVoteView,
  GameAction,
} from "@domain/gameViews";
import type { LocalizedTextMap, SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { DrawingCanvas } from "./DrawingCanvas";

type Act = ((action: GameAction) => void) | undefined;

const translator = (locale: SupportedLocale) => (key: string, params?: Record<string, string | number>) =>
  defaultLocalizer.t(locale, key, params);

/** A blanked word with room between the blanks, plus the letter count. */
export function WordShape({ locale, shape }: { locale: SupportedLocale; shape: LocalizedTextMap }) {
  const t = translator(locale);
  const text = defaultLocalizer.pick(shape, locale);
  const count = [...text].filter((c) => c === "_").length;
  const spaced = text
    .split(" ")
    .map((word) => [...word].join(" "))
    .join("   ");
  return (
    <p className="draw-shape" aria-label={t("games.drawGuess.letters", { count })}>
      <span className="draw-shape__blanks" aria-hidden="true">
        {spaced}
      </span>{" "}
      <span className="draw-shape__count">{t("games.drawGuess.letters", { count })}</span>
    </p>
  );
}

export function WordChoices({
  locale,
  choices,
  busy,
  onAct,
}: {
  locale: SupportedLocale;
  choices: LocalizedTextMap[];
  busy: boolean;
  onAct: Act;
}) {
  const t = translator(locale);
  return (
    <section className="draw-choices" aria-label={t("games.drawGuess.chooseTitle")}>
      <h3 className="party-h2">{t("games.drawGuess.chooseTitle")}</h3>
      {choices.map((word, index) => (
        <button
          key={word.en}
          type="button"
          className="party-btn party-btn--primary draw-choices__word"
          disabled={busy || !onAct}
          onClick={() => onAct?.({ type: "draw_guess_choose", index })}
        >
          {defaultLocalizer.pick(word, locale)}
        </button>
      ))}
    </section>
  );
}

export function GuessFeed({
  locale,
  guesses,
  className,
}: {
  locale: SupportedLocale;
  guesses: DrawGuessView["guesses"];
  className: string;
}) {
  const t = translator(locale);
  return (
    <>
      {guesses.map((g) => (
        <li key={g.id} className={`${className} ${g.correct ? `${className}--correct` : ""}`}>
          <span>
            <strong>{g.name}</strong>:{" "}
            {g.text ?? t("games.drawGuess.gotIt")}
            {g.close ? <em className="draw-close"> {t("games.drawGuess.close")}</em> : null}
          </span>
          {g.correct ? <span aria-label={t("games.drawGuess.gotIt")}>✓</span> : null}
        </li>
      ))}
    </>
  );
}

export function GalleryVote({
  locale,
  vote,
  busy,
  onAct,
}: {
  locale: SupportedLocale;
  vote: GalleryVoteView;
  busy: boolean;
  onAct: Act;
}) {
  const t = translator(locale);
  return (
    <section className="draw-vote">
      <div className="party-row party-row--between">
        <h3 className="party-h2">{t("games.vote.title")}</h3>
        <span className="party-badge party-mono" role="status">
          {t("games.vote.progress", vote.progress)}
        </span>
      </div>
      <p className="party-muted">{t(vote.canVote ? "games.vote.hint" : "games.vote.watch")}</p>
      <ul className="draw-vote__grid">
        {vote.entries.map((entry, index) => {
          const chosen = vote.myVoteId === entry.id;
          const label = entry.prompt
            ? defaultLocalizer.pick(entry.prompt, locale)
            : (entry.promptText ?? "");
          return (
            <li key={entry.id} className={`draw-vote__card ${chosen ? "draw-vote__card--chosen" : ""}`}>
              <DrawingCanvas
                locale={locale}
                strokes={entry.strokes}
                editable={false}
                compact
                ariaLabel={t("games.vote.drawingAria", { number: index + 1, prompt: label })}
              />
              <p className="draw-vote__prompt">
                #{index + 1} {label}
              </p>
              {entry.isMine ? (
                <span className="party-badge">{t("games.vote.mine")}</span>
              ) : vote.canVote ? (
                <button
                  type="button"
                  className={`party-btn ${chosen ? "party-btn--primary" : ""}`}
                  aria-pressed={chosen}
                  disabled={busy || !onAct}
                  onClick={() => onAct?.({ type: "gallery_vote", entryId: entry.id })}
                >
                  {t(chosen ? "games.vote.chosen" : "games.vote.btn")}
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function chainText(
  locale: SupportedLocale,
  text: string | null,
  localized: LocalizedTextMap | null | undefined
): string {
  return localized ? defaultLocalizer.pick(localized, locale) : (text ?? "");
}

/** The pages of one chain book, with the owner's verdict on the guesses. */
export function ChainPages({
  locale,
  play,
  bookIndex,
  entries,
  busy = false,
  onAct,
}: {
  locale: SupportedLocale;
  play: DrawChainView;
  bookIndex: number;
  entries: DrawChainEntry[];
  busy?: boolean;
  onAct?: Act;
}) {
  const t = translator(locale);
  const revealing = play.phase === "reveal" && play.revealBookIndex === bookIndex;
  return (
    <ol className="draw-chain-timeline">
      {entries.map((entry, index) => {
        const verdict = play.verdicts[`${bookIndex}:${entry.step}`];
        const judging = revealing && play.canJudge && index === entries.length - 1;
        return (
          <li key={`${bookIndex}-${entry.step}`} className="draw-chain-entry">
            <div className="party-row party-row--between">
              <span className="party-badge party-mono">
                {t("games.drawChain.stepTag", { step: entry.step })}
              </span>
              <strong>{entry.authorName}</strong>
            </div>
            {entry.kind === "text" ? (
              <p className="draw-chain-entry__text">
                {chainText(locale, entry.text, entry.localized)}
              </p>
            ) : (
              <DrawingCanvas
                locale={locale}
                strokes={entry.strokes}
                editable={false}
                compact
                ariaLabel={t("games.drawGuess.canvasAria", { name: entry.authorName })}
              />
            )}
            {verdict !== undefined ? (
              <span className={`party-badge ${verdict ? "party-badge--ok" : "party-badge--warn"}`}>
                {t(verdict ? "games.drawChain.matched" : "games.drawChain.derailed")}
              </span>
            ) : null}
            {judging ? (
              <div className="party-row" role="group" aria-label={t("games.drawChain.judgeLabel")}>
                {[true, false].map((matched) => (
                  <button
                    key={String(matched)}
                    type="button"
                    className={`party-btn ${verdict === matched ? "party-btn--primary" : ""}`}
                    aria-pressed={verdict === matched}
                    disabled={busy || !onAct}
                    onClick={() => onAct?.({ type: "draw_chain_judge", matched })}
                  >
                    {t(matched ? "games.drawChain.matched" : "games.drawChain.derailed")}
                  </button>
                ))}
              </div>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

export function chainNextKey(play: DrawChainView): string {
  if (play.morePages) return "games.drawChain.nextPageBtn";
  return play.revealBookIndex + 1 >= play.totalBooks
    ? "games.drawChain.finishRevealBtn"
    : "games.drawChain.nextBookBtn";
}
