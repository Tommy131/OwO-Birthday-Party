import { useEffect, useState, type FormEvent } from "react";
import type { GameAction, MissionsView } from "@domain/gameViews";
import type { MissionCardItem, SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { missionAssetForId } from "@modules/party-games/domain/gameAssets";

interface MissionGoalCardProps {
  locale: SupportedLocale;
  play: MissionsView;
  mission: MissionCardItem;
  busy: boolean;
  onAct: (action: GameAction) => void;
}

const WISH_MAX = 140;
const WORD_MAX = 20;

/** Seconds left of a running countdown, ticking while it runs. */
function useCountdownSeconds(endsAt: number | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (endsAt === null) return undefined;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(timer);
  }, [endsAt]);
  return endsAt === null ? null : Math.max(0, Math.ceil((endsAt - now) / 1000));
}

/**
 * One shared goal. Nothing here lets a player declare a goal done: photo goals only show what the
 * server counted, text goals send a word, the countdown goal sends a ready flag. The server
 * completes every goal once its evidence is complete.
 */
export function MissionGoalCard({ locale, play, mission, busy, onAct }: MissionGoalCardProps) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const goal = play.goals[mission.id];
  const completed = play.completedIds.includes(mission.id);
  const mine = play.mySubmittedIds.includes(mission.id);
  const progress = play.progress[mission.id];
  const covered = new Set(goal?.covered ?? []);
  const missing = play.players.filter((p) => !covered.has(p.userId)).map((p) => p.name);
  const kind = mission.kind;
  const isText = kind === "text_wish" || kind === "text_word";
  const [draft, setDraft] = useState("");
  const secondsLeft = useCountdownSeconds(goal?.countdownEndsAt ?? null);

  const send = (evt: FormEvent) => {
    evt.preventDefault();
    if (draft.trim()) onAct({ type: "mission_text", missionId: mission.id, text: draft });
  };

  return (
    <section
      className={`party-card mission-goal-card${completed ? " mission-goal-card--complete" : ""}`}
    >
      <img
        src={missionAssetForId(mission.id)}
        alt=""
        className="mission-goal-card__art"
        aria-hidden="true"
      />
      <h2 className="party-h2">{defaultLocalizer.pick(mission.title, locale)}</h2>
      <p className="party-muted">{defaultLocalizer.pick(mission.detail, locale)}</p>

      {kind === "photo_cover" || kind === "photo_trio" ? (
        <>
          <ul className="mission-goal-card__people" aria-label={t("games.missionWhoIsDone")}>
            {play.players.map((p) => (
              <li key={p.userId} className="party-badge">
                <span aria-hidden="true">{covered.has(p.userId) ? "✓" : "○"}</span>{" "}
                {p.name}
                <span className="party-visually-hidden">
                  {" — "}
                  {t(covered.has(p.userId) ? "games.missionCovered" : "games.missionNotYet")}
                </span>
              </li>
            ))}
          </ul>
          {!completed ? <p className="party-muted">{t("games.missionPhotoHow")}</p> : null}
        </>
      ) : null}

      {isText ? (
        <>
          {!completed && !mine && play.canSubmit ? (
            <form className="party-field" onSubmit={send}>
              <label htmlFor={`mission-text-${mission.id}`} className="party-label">
                {t(kind === "text_wish" ? "games.missionWishLabel" : "games.missionWordLabel")}
              </label>
              <div className="party-row">
                <input
                  id={`mission-text-${mission.id}`}
                  type="text"
                  className="party-input"
                  lang="en"
                  autoComplete="off"
                  maxLength={kind === "text_wish" ? WISH_MAX : WORD_MAX}
                  value={draft}
                  disabled={busy}
                  onChange={(e) => setDraft(e.target.value)}
                />
                <button
                  type="submit"
                  className="party-btn party-btn--primary"
                  disabled={busy || draft.trim().length === 0}
                >
                  {t("games.missionSend")}
                </button>
              </div>
            </form>
          ) : null}
          {goal && goal.texts.length > 0 ? (
            <>
              {kind === "text_word" ? (
                <p className="mission-goal-card__sentence" aria-label={t("games.missionSentence")}>
                  {goal.texts.map((entry) => entry.text).join(" ")}
                </p>
              ) : (
                <ul className="mission-goal-card__texts" aria-label={t("games.missionWishes")}>
                  {goal.texts.map((entry) => (
                    <li key={entry.userId}>
                      <strong>{entry.name}</strong>: {entry.text}
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : null}
        </>
      ) : null}

      {kind === "ready_countdown" ? (
        <>
          {!completed && play.canSubmit ? (
            <div className="party-row">
              <button
                type="button"
                className={`party-btn ${mine ? "party-btn--accent" : "party-btn--primary"}`}
                aria-pressed={mine}
                disabled={busy || secondsLeft !== null}
                onClick={() =>
                  onAct({ type: "mission_ready", missionId: mission.id, ready: !mine })
                }
              >
                {t(mine ? "games.missionReadyCancel" : "games.missionReady")}
              </button>
            </div>
          ) : null}
          {secondsLeft !== null && !completed ? (
            <p className="mission-goal-card__countdown" role="status">
              <span aria-hidden="true" className="mission-goal-card__count">
                {secondsLeft}
              </span>
              <span className="party-visually-hidden">
                {t("games.missionCountdownRunning", { seconds: secondsLeft })}
              </span>
            </p>
          ) : null}
        </>
      ) : null}

      {kind === undefined || kind === "team" ? (
        <div className="party-row">
          <button
            type="button"
            className="party-btn party-btn--primary"
            aria-pressed={mine}
            disabled={busy || mine || completed}
            onClick={() => onAct({ type: "mission_submit", missionId: mission.id })}
          >
            {completed
              ? t("games.missionGoalDone")
              : mine
                ? t("games.missionJoined")
                : t("games.missionJoinGoal")}
          </button>
        </div>
      ) : null}

      <p className="party-muted" role="status">
        {completed
          ? t("games.missionGoalDone")
          : t("games.missionProgress", {
              submitted: progress?.submitted ?? 0,
              total: progress?.total ?? 0,
            })}
        {!completed && missing.length > 0 && secondsLeft === null
          ? ` · ${t("games.missionWaitingFor", { names: missing.join(", ") })}`
          : ""}
      </p>
    </section>
  );
}
