/**
 * Tells the server that somebody is looking at the living-room page, so it keeps asking Spotify
 * what plays even while no television is on.
 */
import { useEffect } from "react";
import { apiSend } from "@app/apiClient";

const REPORT_MS = 10_000;

export function useScreenWatch(): void {
  useEffect(() => {
    const report = () => {
      if (document.visibilityState === "visible") {
        void apiSend("/api/screen/watching", "POST", {});
      }
    };
    report();
    const timer = window.setInterval(report, REPORT_MS);
    document.addEventListener("visibilitychange", report);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", report);
    };
  }, []);
}
