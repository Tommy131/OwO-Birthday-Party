/**
 * When the party spaces are open. The photo wall and the games open at 00:00 on the day of the
 * party and close at 04:00 the next morning (Berlin time). No scheduled party means no limit.
 */
import { atLocalHourMs, startOfDayMs } from "../../invitations/domain/partyTime.js";

/** Hours after midnight of the day after the party until which the spaces stay open. */
export const CLOSING_HOUR = 4;

export interface PartyWindow {
  opensMs: number;
  closesMs: number;
}

export function partyWindowFor(eventTimeUtc: string): PartyWindow {
  const opensMs = startOfDayMs(eventTimeUtc);
  // 30 hours after midnight is always the next day, even when clocks change that night.
  const nextMidnightMs = startOfDayMs(new Date(opensMs + 30 * 3_600_000).toISOString());
  return { opensMs, closesMs: atLocalHourMs(nextMidnightMs, CLOSING_HOUR) };
}

export interface PartyAccess {
  /** `false` when no party is scheduled: nothing to limit. */
  configured: boolean;
  open: boolean;
  /** The window that is running, or the next one; `null` once every party is over. */
  opensAt: string | null;
  closesAt: string | null;
}

export function evaluatePartyAccess(eventTimes: readonly string[], nowMs: number): PartyAccess {
  const windows = eventTimes
    .map(partyWindowFor)
    .filter((w) => Number.isFinite(w.opensMs))
    .sort((a, b) => a.opensMs - b.opensMs);
  if (windows.length === 0) {
    return { configured: false, open: true, opensAt: null, closesAt: null };
  }
  const iso = (ms: number) => new Date(ms).toISOString();
  const running = windows.find((w) => w.opensMs <= nowMs && nowMs < w.closesMs);
  if (running) {
    return { configured: true, open: true, opensAt: iso(running.opensMs), closesAt: iso(running.closesMs) };
  }
  const next = windows.find((w) => w.opensMs > nowMs);
  return next
    ? { configured: true, open: false, opensAt: iso(next.opensMs), closesAt: iso(next.closesMs) }
    : { configured: true, open: false, opensAt: null, closesAt: null };
}
