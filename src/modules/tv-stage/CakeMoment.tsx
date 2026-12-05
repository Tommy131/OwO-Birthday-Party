/**
 * The countdown reaching zero is the high point of the evening: confetti and the greeting take
 * the screen for a while. Only the moment of arrival counts, not a screen opened later.
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { PartyIcon } from "@core/ui/icons";

const SHOWN_MS = 30_000;
const PIECES = 80;

export function CakeMoment({
  locale,
  remaining,
}: {
  locale: SupportedLocale;
  remaining: number | null;
}) {
  const [active, setActive] = useState(false);
  const previous = useRef<number | null>(null);

  useEffect(() => {
    const before = previous.current;
    previous.current = remaining;
    if (remaining === 0 && before !== null && before > 0) setActive(true);
    if (remaining !== 0) setActive(false);
  }, [remaining]);

  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => setActive(false), SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [active]);

  if (!active) return null;
  return (
    <div className="cake-moment" role="alert">
      <div className="cake-moment__confetti" aria-hidden="true">
        {Array.from({ length: PIECES }, (_, i) => (
          <span
            key={i}
            // Spread by a fixed pattern: every screen rains the same way, without randomness.
            style={
              {
                "--x": `${(i * 37) % 100}%`,
                "--delay": `${((i * 53) % 40) / 10}s`,
                "--fall": `${3 + ((i * 29) % 25) / 10}s`,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <div className="cake-moment__greeting">
        <PartyIcon name="cake" size={96} />
        <p>{defaultLocalizer.t(locale, "tv.cakeTimeBanner")}</p>
      </div>
    </div>
  );
}
