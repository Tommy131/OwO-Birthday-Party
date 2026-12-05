/**
 * The cake-cutting show on a guest's own phone: it opens by itself when the countdown reaches
 * zero, and again whenever the guest asks to watch it once more.
 */
import { useEffect, useState } from "react";
import type { SupportedLocale } from "@domain/types";
import { useCountdown } from "@core/ui/useCountdown";
import type { RoomBus } from "@app/useLiveRoom";
import { CakeCeremony } from "./CakeCeremony";
import { useCakeArrival } from "./useCakeArrival";
import { useCakeTime } from "./useCakeTime";

interface PartyCakeCeremonyProps {
  locale: SupportedLocale;
  bus: RoomBus;
  /** Guests in the room right now. */
  present: number;
  /** Raised to open the show again. */
  replaySignal: number;
  /** Told whether the cake has been cut, so a page can offer to watch it again. */
  onPassedChange: (passed: boolean) => void;
}

export function PartyCakeCeremony({
  locale,
  bus,
  present,
  replaySignal,
  onPassedChange,
}: PartyCakeCeremonyProps) {
  const cake = useCakeTime(bus);
  const remaining = useCountdown(cake.cakeTimeUtc);
  const arrival = useCakeArrival(remaining);
  const [open, setOpen] = useState(false);
  const passed = remaining === 0;

  useEffect(() => {
    if (arrival > 0) setOpen(true);
  }, [arrival]);
  useEffect(() => {
    if (replaySignal > 0) setOpen(true);
  }, [replaySignal]);
  useEffect(() => {
    onPassedChange(passed);
  }, [passed, onPassedChange]);

  return open ? (
    <CakeCeremony locale={locale} present={present} onClose={() => setOpen(false)} />
  ) : null;
}
