import type { GameAction, LeaderboardEntry, MissionsView, TriviaView } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { missionAssetForId } from "@modules/party-games/domain/gameAssets";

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

export function MissionsBoard({
  locale,
  play,
  busy,
  onAct,
}: {
  locale: SupportedLocale;
  play: MissionsView;
  busy: boolean;
  onAct?: ((action: GameAction) => void) | undefined;
}) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  return (
    <div className="party-container">
      {onAct && play.canSubmit ? (
        <div className="party-grid">
          {play.missions.map((mission) => {
            const submitted = play.mySubmittedIds.includes(mission.id);
            const completed = play.completedIds.includes(mission.id);
            const progress = play.progress[mission.id];
            return (
              <section key={mission.id} className={`party-card mission-goal-card${completed ? " mission-goal-card--complete" : ""}`}>
                <img
                  src={missionAssetForId(mission.id)}
                  alt=""
                  className="mission-goal-card__art"
                  aria-hidden="true"
                />
                <h2 className="party-h2">{defaultLocalizer.pick(mission.title, locale)}</h2>
                <p className="party-muted">{defaultLocalizer.pick(mission.detail, locale)}</p>
                <div className="party-row">
                  <button
                    type="button"
                    className={`party-btn ${completed ? "party-btn--accent" : "party-btn--primary"}`}
                    aria-pressed={submitted}
                    disabled={busy || submitted || completed}
                    onClick={() => onAct({ type: "mission_submit", missionId: mission.id })}
                  >
                    {completed ? t("games.missionGoalDone") : submitted ? t("games.missionJoined") : t("games.missionJoinGoal")}
                  </button>
                </div>
                <p className="party-muted" role="status">
                  {t("games.missionProgress", { submitted: progress?.submitted ?? 0, total: progress?.total ?? 0 })}
                </p>
              </section>
            );
          })}
        </div>
      ) : null}
      <Leaderboard locale={locale} entries={play.leaderboard} />
    </div>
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
  return (
    <div className="party-container">
      {question ? (
        <section className="party-card">
          <span className="party-badge party-mono">
            {t("games.questionOf", {
              number: play.questionNumber,
              total: play.questionCount,
            })}
          </span>
          <h2 className="party-h2">{defaultLocalizer.pick(question.question, locale)}</h2>
          <div className="party-grid">
            {question.options[locale].map((option, idx) => {
              const chosen = play.myAnswer === idx;
              const correct = reveal?.correctIndex === idx;
              return (
                <button
                  key={option}
                  type="button"
                  className={`party-btn ${
                    correct ? "party-btn--accent" : chosen ? "party-btn--primary" : ""
                  }`}
                  aria-pressed={chosen}
                  disabled={busy || !onAct || !play.canAnswer}
                  onClick={() => onAct?.({ type: "trivia_answer", optionIndex: idx })}
                >
                  {correct ? "✓ " : ""}
                  {option}
                  {reveal ? ` (${reveal.optionCounts[idx] ?? 0})` : ""}
                </button>
              );
            })}
          </div>
          <p className="party-muted" role="status">
            {t("games.answerProgress", { ...play.answerProgress })}
          </p>
          {reveal ? (
            <p
              className={`party-banner ${
                play.myAnswer === reveal.correctIndex ? "party-banner--success" : ""
              }`}
              role="status"
            >
              {play.myAnswer === null
                ? ""
                : `${t(
                    play.myAnswer === reveal.correctIndex
                      ? "games.triviaCorrect"
                      : "games.triviaWrong"
                  )} — `}
              {defaultLocalizer.pick(reveal.funFact, locale)}
            </p>
          ) : null}
        </section>
      ) : null}
      <Leaderboard locale={locale} entries={play.leaderboard} />
    </div>
  );
}
