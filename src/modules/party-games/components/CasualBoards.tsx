import { useState } from "react";
import type { GameAction, LeaderboardEntry, TriviaView } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { PartyIcon } from "@core/ui/icons";

export function Leaderboard({
  locale,
  entries,
}: {
  locale: SupportedLocale;
  entries: LeaderboardEntry[];
}) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  return (
    <section className="party-card">
      <h2 className="party-h2">{t("games.leaderboard")}</h2>
      <ol className="party-list">
        {entries.map((entry, index) => (
          <li key={entry.userId} className="party-list__item">
            <strong>
              {index + 1}. {entry.name}
            </strong>
            <span className="party-badge party-mono">
              {t("games.points", { score: entry.score })}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function TriviaBoard({
  locale,
  play,
  busy,
  onAct,
}: {
  locale: SupportedLocale;
  play: TriviaView;
  busy: boolean;
  onAct?: ((action: GameAction) => void) | undefined;
}) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const { question, reveal } = play;
  // Multiple choice is collected first and sent once; it belongs to one question only.
  const [picked, setPicked] = useState<{ id: string; indexes: number[] }>({ id: "", indexes: [] });
  const selection = question && picked.id === question.id ? picked.indexes : [];
  const choose = (idx: number) => {
    if (!question?.multiple) {
      onAct?.({ type: "trivia_answer", optionIndexes: [idx] });
      return;
    }
    setPicked({
      id: question.id,
      indexes: selection.includes(idx)
        ? selection.filter((i) => i !== idx)
        : [...selection, idx],
    });
  };
  const answeredRight =
    play.myAnswer !== null &&
    reveal !== null &&
    play.myAnswer.length === reveal.correctIndexes.length &&
    reveal.correctIndexes.every((i) => play.myAnswer!.includes(i));
  return (
    <div className="party-container">
      {question ? (
        <section className="party-card quiz-board">
          <span className="party-badge party-mono">
            {t("games.questionOf", {
              number: play.questionNumber,
              total: play.questionCount,
            })}
          </span>
          <h2 className="party-h2">{defaultLocalizer.pick(question.question, locale)}</h2>
          {question.multiple ? <p className="party-muted">{t("games.triviaMultipleHint")}</p> : null}
          <div className="party-grid quiz-choices">
            {question.options[locale].map((option, idx) => {
              const chosen = play.myAnswer?.includes(idx) ?? false;
              const pending = play.canAnswer && selection.includes(idx);
              const correct = reveal?.correctIndexes.includes(idx) ?? false;
              return (
                <button
                  key={idx}
                  type="button"
                  className={`party-btn ${
                    correct || pending ? "party-btn--accent" : chosen ? "party-btn--primary" : ""
                  }`}
                  aria-pressed={chosen || pending}
                  disabled={busy || !onAct || !play.canAnswer}
                  onClick={() => choose(idx)}
                >
                  {correct || pending ? <PartyIcon name="check" size={16} /> : null}
                  {option}
                  {reveal ? ` (${reveal.optionCounts[idx] ?? 0})` : ""}
                </button>
              );
            })}
          </div>
          {question.multiple && onAct && play.canAnswer ? (
            <button
              type="button"
              className="party-btn party-btn--primary"
              disabled={busy || selection.length === 0}
              onClick={() => onAct({ type: "trivia_answer", optionIndexes: selection })}
            >
              {t("games.triviaSubmit")}
            </button>
          ) : null}
          <p className="party-muted" role="status">
            {t("games.answerProgress", { ...play.answerProgress })}
          </p>
          {reveal && (play.myAnswer !== null || defaultLocalizer.pick(reveal.funFact, locale)) ? (
            <p
              className={`party-banner ${answeredRight ? "party-banner--success" : ""}`}
              role="status"
            >
              {play.myAnswer === null
                ? ""
                : t(answeredRight ? "games.triviaCorrect" : "games.triviaWrong")}
              {play.myAnswer !== null && defaultLocalizer.pick(reveal.funFact, locale) ? " — " : ""}
              {defaultLocalizer.pick(reveal.funFact, locale)}
            </p>
          ) : null}
        </section>
      ) : null}
      <Leaderboard locale={locale} entries={play.leaderboard} />
    </div>
  );
}
