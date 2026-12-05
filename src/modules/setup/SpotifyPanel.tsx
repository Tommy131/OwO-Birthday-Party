import { useEffect, useState } from "react";
import type { SpotifyStatus } from "@domain/screen";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import { apiFetch, apiSend } from "@app/apiClient";
import { PartyIcon } from "@core/ui/icons";

/** The host lets the screen read what is playing on their Spotify. */
export function SpotifyPanel({ locale }: { locale: SupportedLocale }) {
  const [status, setStatus] = useState<SpotifyStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const t = (key: string) => defaultLocalizer.t(locale, key);
  // Spotify sends the host back here with the outcome.
  const outcome = new URLSearchParams(window.location.search).get("spotify");

  useEffect(() => {
    void apiFetch<SpotifyStatus>("/api/spotify").then((res) => {
      if (res.ok) setStatus(res.data);
      else setError(errorText(locale, res.error));
    });
  }, [locale]);

  const disconnect = async () => {
    const res = await apiSend<SpotifyStatus>("/api/spotify", "DELETE");
    if (res.ok) setStatus(res.data);
    else setError(errorText(locale, res.error));
  };

  return (
    <div className="party-container">
      <section className="party-card">
        <h2 className="party-h2"><PartyIcon name="music" size={20} /> {t("nowPlaying.panelTitle")}</h2>
        <p className="party-muted">{t("nowPlaying.panelHint")}</p>
        {error ? (
          <p className="party-banner party-banner--error" role="alert">
            {error}
          </p>
        ) : null}
        {outcome === "failed" ? (
          <p className="party-banner party-banner--error" role="alert">
            {t("nowPlaying.failed")}
          </p>
        ) : null}
        {status ? (
          <p className="party-banner" role="status">
            {t(
              !status.configured
                ? "nowPlaying.unconfigured"
                : status.problem === "forbidden"
                  ? "nowPlaying.forbidden"
                  : status.connected
                    ? "nowPlaying.connected"
                    : "nowPlaying.notConnected"
            )}
          </p>
        ) : null}
        {status?.connected && !status.canQueue ? (
          <p className="party-banner" role="status">
            {t("songs.reconnect")}
          </p>
        ) : null}
        {status?.configured ? (
          <div className="party-row">
            <a className="party-btn party-btn--spotify" href="/api/spotify/connect">
              {t("nowPlaying.connect")}
            </a>
            {status.connected ? (
              <button type="button" className="party-btn" onClick={() => void disconnect()}>
                {t("nowPlaying.disconnect")}
              </button>
            ) : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}
