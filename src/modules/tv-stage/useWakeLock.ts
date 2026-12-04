/** Keeps the television awake while the show runs, where the browser allows it. */
import { useEffect } from "react";

export function useWakeLock(active: boolean): void {
  useEffect(() => {
    const wakeLock = navigator.wakeLock;
    if (!active || !wakeLock) return;
    let lock: WakeLockSentinel | null = null;
    let disposed = false;
    const acquire = () => {
      if (document.visibilityState !== "visible") return;
      void wakeLock
        .request("screen")
        .then((next) => {
          if (disposed) void next.release();
          else lock = next;
        })
        .catch(() => {});
    };
    acquire();
    // The browser drops the lock whenever the page is hidden.
    document.addEventListener("visibilitychange", acquire);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release();
    };
  }, [active]);
}
