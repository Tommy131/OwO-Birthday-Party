import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { formatDateTime } from "@core/i18n/formatDate";
import { FlipCountdown } from "@core/ui/FlipCountdown";
import { useCountdown } from "@core/ui/useCountdown";
import { PartyIcon } from "@core/ui/icons";

interface PartyCountdownCardProps {
  locale: SupportedLocale;
  eventTimeUtc: string;
  cakeTimeUtc: string | null;
  /** True right after the guest accepted: launches the fireworks. */
  justAccepted: boolean;
  onEnterParty: () => void;
}

const CONFETTI = 26;
const BURSTS = 3;

/** The reward for saying yes: a glowing countdown to the party, then to the cake. */
export function PartyCountdownCard({
  locale,
  eventTimeUtc,
  cakeTimeUtc,
  justAccepted,
  onEnterParty,
}: PartyCountdownCardProps) {
  const t = (key: string, params?: Record<string, string>) =>
    defaultLocalizer.t(locale, key, params);
  const untilParty = useCountdown(eventTimeUtc) ?? 0;
  const untilCake = useCountdown(cakeTimeUtc);

  // Count to the party first; once it runs, to the cake if the host set a time.
  const phase =
    untilParty > 0 ? "party" : untilCake !== null && untilCake > 0 ? "cake" : "live";
  const heading = t(
    phase === "party"
      ? "countdown.untilParty"
      : phase === "cake"
        ? "countdown.untilCake"
        : untilCake === 0
          ? "tv.cakeTimeBanner"
          : "countdown.partyIsOn"
  );

  return (
    <section className={`celebrate-card celebrate-card--${phase}`} data-phase={phase}>
      <div className="celebrate-card__confetti" aria-hidden="true">
        {Array.from({ length: CONFETTI }, (_, i) => (
          <span key={i} style={{ "--i": i } as React.CSSProperties} />
        ))}
      </div>
      {justAccepted || phase === "live" ? (
        <div className="celebrate-card__fireworks" aria-hidden="true">
          {Array.from({ length: BURSTS }, (_, burst) => (
            <span
              key={burst}
              className="celebrate-card__burst"
              style={{ "--b": burst } as React.CSSProperties}
            >
              {Array.from({ length: 12 }, (_, ray) => (
                <i key={ray} style={{ "--r": ray } as React.CSSProperties} />
              ))}
            </span>
          ))}
        </div>
      ) : null}

      <div className="celebrate-card__content">
        <span className="celebrate-card__eyebrow">{t("countdown.seeYou")}</span>
        <h2 className="celebrate-card__title">{heading}</h2>
        {phase === "live" ? (
          <p className="celebrate-card__cake" aria-hidden="true">
            🎂
          </p>
        ) : (
          <FlipCountdown
            locale={locale}
            seconds={phase === "party" ? untilParty : untilCake!}
            label={heading}
          />
        )}
        <p className="celebrate-card__when">{formatDateTime(locale, eventTimeUtc)}</p>
        {phase === "party" && cakeTimeUtc ? (
          <p className="celebrate-card__when">
            <PartyIcon name="cake" size={16} /> {t("countdown.cakeSetFor", { time: formatDateTime(locale, cakeTimeUtc) })}
          </p>
        ) : null}
        <button type="button" className="party-btn celebrate-card__enter" onClick={onEnterParty}>
          {t("countdown.enterParty")} <PartyIcon name="arrow-right" />
        </button>
      </div>
    </section>
  );
}
