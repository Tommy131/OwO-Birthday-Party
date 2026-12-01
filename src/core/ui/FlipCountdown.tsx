import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { splitSeconds } from "./useCountdown";

const UNITS = ["days", "hours", "minutes", "seconds"] as const;

/** Large digit tiles that flip whenever their value changes. */
export function FlipCountdown({
  locale,
  seconds,
  label,
}: {
  locale: SupportedLocale;
  seconds: number;
  /** What is being counted down to, for screen readers. */
  label: string;
}) {
  const parts = splitSeconds(seconds);
  const t = (key: string) => defaultLocalizer.t(locale, key);
  const spoken = UNITS.slice(0, 3)
    .map((unit) => `${parts[unit]} ${t(`countdown.${unit}`)}`)
    .join(" ");

  return (
    // Seconds are not announced: a screen reader would never stop talking.
    <div className="flip-countdown" role="timer" aria-label={`${label}: ${spoken}`}>
      {UNITS.map((unit) => {
        const value = String(parts[unit]).padStart(2, "0");
        return (
          <div key={unit} className="flip-countdown__unit" aria-hidden="true">
            <span className="flip-countdown__tile">
              {/* A new key restarts the flip animation. */}
              <span key={value} className="flip-countdown__digits">
                {value}
              </span>
            </span>
            <span className="flip-countdown__label">{t(`countdown.${unit}`)}</span>
          </div>
        );
      })}
    </div>
  );
}
