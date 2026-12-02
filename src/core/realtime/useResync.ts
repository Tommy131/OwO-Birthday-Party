import { useEffect, useRef } from "react";

/** A visible page that heard nothing for this long asks the server what it missed. */
export const RESYNC_INTERVAL_MS = 20_000;

/**
 * Safety net for live updates: a phone that slept, a flaky network or a proxy that silently
 * dropped the socket can lose a "something changed" frame, and nothing would ever re-fetch.
 * Fetches again when the page returns to the foreground, when the network comes back and, while
 * the page is visible, every so often.
 */
export function useResync(refresh: () => void, intervalMs = RESYNC_INTERVAL_MS): void {
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  useEffect(() => {
    const run = () => {
      if (document.visibilityState === "visible") refreshRef.current();
    };
    const timer = window.setInterval(run, intervalMs);
    document.addEventListener("visibilitychange", run);
    window.addEventListener("online", run);
    window.addEventListener("focus", run);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", run);
      window.removeEventListener("online", run);
      window.removeEventListener("focus", run);
    };
  }, [intervalMs]);
}
