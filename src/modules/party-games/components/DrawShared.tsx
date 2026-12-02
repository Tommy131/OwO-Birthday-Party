/** Pieces of the drawing games that the phone table, the page and the TV all show. */
import type {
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
