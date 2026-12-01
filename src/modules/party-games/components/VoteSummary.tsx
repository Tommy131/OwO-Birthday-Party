import type { GameLogEntry, GameSeat, VoteResult } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";

export function VoteSummary({
  locale,
  result,
  players,
}: {
  locale: SupportedLocale;
  result: VoteResult;
  players: GameSeat[];
}) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const name = (id: string) => players.find((p) => p.userId === id)?.name ?? "?";
  return (
    <section className="party-card">
      <h2 className="party-h2">{t("games.lastVoteTitle")}</h2>
      <ul className="party-list">
        {result.tally.map((entry) => (
          <li key={entry.targetUserId ?? "abstain"} className="party-list__item">
            <strong>
              {entry.targetUserId ? name(entry.targetUserId) : t("games.abstain")} ·{" "}
              {t("games.voteCount", { count: entry.voterIds.length })}
            </strong>
            <span className="party-muted">{entry.voterIds.map(name).join(", ")}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function GameLog({ locale, log }: { locale: SupportedLocale; log: GameLogEntry[] }) {
  if (log.length === 0) return null;
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  return (
    <section className="party-card">
      <h2 className="party-h2">{t("games.timelineTitle")}</h2>
      <ul className="party-list" aria-live="polite">
        {log
          .slice(-8)
          .reverse()
          .map((entry) => (
            <li key={entry.id} className="party-list__item">
              <span>{t(`games.log.${entry.key}`, { names: entry.names.join(", ") })}</span>
              <span className="party-badge">{t("games.roundBadge", { round: entry.round })}</span>
            </li>
          ))}
      </ul>
    </section>
  );
}
