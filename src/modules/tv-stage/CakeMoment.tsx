/**
 * The countdown reaching zero is the high point of the evening: the cake-cutting show takes the
 * screen for a while and plays on a loop. Only the moment of arrival counts, not a screen opened
 * later.
 */
import { useEffect, useState } from "react";
import type { SupportedLocale } from "@domain/types";
import { CakeCeremony } from "@modules/countdown/CakeCeremony";
import { useCakeArrival } from "@modules/countdown/useCakeArrival";

/** Long enough for a few rounds of the show. */
const SHOWN_MS = 60_000;

export function CakeMoment({
  locale,
  remaining,
  present,
}: {
  locale: SupportedLocale;
  remaining: number | null;
  /** Guests in the room: the cake is cut into that many pieces. */
  present: number;
}) {
  const [active, setActive] = useState(false);
  const arrival = useCakeArrival(remaining);

  useEffect(() => {
    if (arrival > 0) setActive(true);
  }, [arrival]);
  useEffect(() => {
    if (remaining !== 0) setActive(false);
  }, [remaining]);

  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => setActive(false), SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [active, arrival]);

  if (!active) return null;
  return (
    <div className="cake-moment" role="alert">
      <CakeCeremony locale={locale} present={present} />
    </div>
  );
}
