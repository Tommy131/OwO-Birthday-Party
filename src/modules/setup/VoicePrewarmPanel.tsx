import { useCallback, useEffect, useState } from "react";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import { apiFetch, apiSend } from "@app/apiClient";

interface PrewarmStatus {
  running: boolean;
  total: number;
  done: number;
  failed: number;
}

const POLL_MS = 3000;

/** The host prepares the narration clips before the party; already made ones are kept. */
export function VoicePrewarmPanel({ locale }: { locale: SupportedLocale }) {
  const [status, setStatus] = useState<PrewarmStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);

  const refresh = useCallback(async () => {
    const res = await apiFetch<PrewarmStatus>("/api/voice/prewarm");
    if (res.ok) setStatus(res.data);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!status?.running) return;
    const timer = window.setTimeout(() => void refresh(), POLL_MS);
    return () => window.clearTimeout(timer);
  }, [status, refresh]);

  const start = async () => {
    setError(null);
    const res = await apiSend<PrewarmStatus>("/api/voice/prewarm", "POST", {});
    if (res.ok) setStatus(res.data);
    else setError(errorText(locale, res.error));
  };

  return (
    <div className="party-container">
      <section className="party-card">
        <h2 className="party-h2">🔊 {t("voice.panelTitle")}</h2>
        <p className="party-muted">{t("voice.panelHint")}</p>
        {error ? (
          <p className="party-banner party-banner--error" role="alert">
            {error}
          </p>
        ) : null}
        {status && status.total > 0 ? (
          <p className="party-banner" role="status">
            {t("voice.progress", { done: status.done, total: status.total })}
            {status.failed > 0 ? ` · ${t("voice.failed", { count: status.failed })}` : ""}
          </p>
        ) : null}
        <div className="party-row">
          <button
            type="button"
            className="party-btn party-btn--primary"
            disabled={status === null || status.running}
            onClick={() => void start()}
          >
            {t(status?.running ? "voice.preparing" : "voice.prepare")}
          </button>
        </div>
      </section>
    </div>
  );
}
