/** The hosts live in Germany: "party day" and its midnight are counted in this time zone. */
export const PARTY_TIME_ZONE = "Europe/Berlin";

/** Milliseconds the zone is ahead of UTC at the given instant. */
export function zoneOffsetMs(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const value = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asIfUtc = Date.UTC(
    value("year"),
    value("month") - 1,
    value("day"),
    value("hour"),
    value("minute"),
    value("second")
  );
  return asIfUtc - Math.floor(at.getTime() / 1000) * 1000;
}

/** The instant at which a clock in `timeZone` shows `hour`:00 on the day that starts at `midnightMs`. */
export function atLocalHourMs(
  midnightMs: number,
  hour: number,
  timeZone: string = PARTY_TIME_ZONE
): number {
  const approx = midnightMs + hour * 3_600_000;
  // Clocks may have changed between midnight and that hour.
  return approx - (zoneOffsetMs(new Date(approx), timeZone) - zoneOffsetMs(new Date(midnightMs), timeZone));
}

/** 00:00 of the calendar day on which `iso` falls, in `timeZone`, as an epoch time. */
export function startOfDayMs(iso: string, timeZone: string = PARTY_TIME_ZONE): number {
  const at = new Date(iso);
  const local = new Date(at.getTime() + zoneOffsetMs(at, timeZone));
  const midnightAsIfUtc = Date.UTC(
    local.getUTCFullYear(),
    local.getUTCMonth(),
    local.getUTCDate()
  );
  // The offset at midnight can differ from the one at the party (clocks change at night).
  const guess = midnightAsIfUtc - zoneOffsetMs(at, timeZone);
  return midnightAsIfUtc - zoneOffsetMs(new Date(guess), timeZone);
}
