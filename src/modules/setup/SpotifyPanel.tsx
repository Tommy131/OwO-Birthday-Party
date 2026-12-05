import { useCallback, useEffect, useState } from "react";
import type { SpotifyStatus } from "@domain/screen";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import { apiFetch, apiSend } from "@app/apiClient";
import { PartyIcon } from "@core/ui/icons";
import { SpotifyAppForm } from "./SpotifyAppForm";

interface SpotifyPanelProps {
  locale: SupportedLocale;
  /** What Spotify said when it sent the host back here. */
  outcome: string | null;
}

/** The host enters the app, then lets the screen read what is playing on their Spotify. */
export function SpotifyPanel({ locale, outcome }: SpotifyPanelProps) {
  const [status, setStatus] = useState<SpotifyStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const t = (key: string) => defaultLocalizer.t(locale, key);

  const load = useCallback(async () => {
    const res = await apiFetch<SpotifyStatus>("/api/spotify");
    if (res.ok) setStatus(res.data);
    else setError(errorText(locale, res.error));
  }, [locale]);

  useEffect(() => {
    void load();
  }, [load]);

  const disconnect = async () => {
    const res = await apiSend<SpotifyStatus>("/api/spotify", "DELETE");
    if (res.ok) setStatus(res.data);
    else setError(errorText(locale, res.error));
  };

  return (
    <div className="party-container">
      <SpotifyAppForm locale={locale} onChanged={() => void load()} />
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
