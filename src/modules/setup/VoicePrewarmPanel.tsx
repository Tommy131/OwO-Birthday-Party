import { useCallback, useEffect, useState } from "react";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import { apiFetch, apiSend } from "@app/apiClient";
import { ConfirmModal } from "@core/ui/ConfirmModal";
import { PartyIcon } from "@core/ui/icons";

interface PrewarmStatus {
  running: boolean;
  total: number;
  done: number;
  failed: number;
  expected: number;
  ready: number;
}

const POLL_MS = 3000;

/**
 * The host prepares the narration clips before the party. Once the server has them all, preparing
 * stays off until the host clears them.
 */
export function VoicePrewarmPanel({ locale }: { locale: SupportedLocale }) {
  const [status, setStatus] = useState<PrewarmStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [removed, setRemoved] = useState<number | null>(null);
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);

  const refresh = useCallback(async () => {
    const res = await apiFetch<PrewarmStatus>("/api/voice/prewarm");
    if (res.ok) setStatus(res.data);
    else setError(errorText(locale, res.error));
  }, [locale]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!status?.running) return;
    const timer = window.setTimeout(() => void refresh(), POLL_MS);
    return () => window.clearTimeout(timer);
  }, [status, refresh]);

  const clear = async () => {
    setClearing(true);
    setError(null);
    const res = await apiSend<{ removed: number }>("/api/voice/clips", "DELETE");
    setClearing(false);
    setConfirming(false);
    if (!res.ok) return setError(errorText(locale, res.error));
    setRemoved(res.data.removed);
    await refresh();
  };

  const start = async () => {
    setError(null);
    setRemoved(null);
    const res = await apiSend<PrewarmStatus>("/api/voice/prewarm", "POST", {});
    if (res.ok) setStatus(res.data);
    else setError(errorText(locale, res.error));
  };

  const complete = status !== null && status.expected > 0 && status.ready >= status.expected;
  const unavailable = status !== null && status.expected === 0;
  const label = status?.running
    ? "voice.preparing"
    : status && status.ready > 0 && !complete
      ? "voice.prepareMissing"
      : "voice.prepare";

  return (
    <div className="party-container">
      <section className="party-card">
        <h2 className="party-h2"><PartyIcon name="volume" size={20} /> {t("voice.panelTitle")}</h2>
        <p className="party-muted">{t("voice.panelHint")}</p>
        {error ? (
          <p className="party-banner party-banner--error" role="alert">
            {error}
          </p>
        ) : null}
        {status && !status.running && status.expected > 0 ? (
          <p className="party-banner" role="status">
            {t(complete ? "voice.complete" : "voice.ready", {
              ready: status.ready,
              total: status.expected,
            })}
          </p>
        ) : null}
        {unavailable ? (
          <p className="party-banner" role="status">
            {t("voice.unavailable")}
          </p>
        ) : null}
        {status && status.total > 0 && (status.running || status.failed > 0) ? (
          <p className="party-banner" role="status">
            {t("voice.progress", { done: status.done, total: status.total })}
            {status.failed > 0 ? ` · ${t("voice.failed", { count: status.failed })}` : ""}
          </p>
        ) : null}
        <div className="party-row">
          <button
            type="button"
            className="party-btn party-btn--primary"
            disabled={status === null || status.running || complete || unavailable}
            onClick={() => void start()}
          >
            {t(label)}
          </button>
          <button type="button" className="party-btn" onClick={() => setConfirming(true)}>
            {t("voice.clear")}
          </button>
        </div>
        {removed !== null ? (
          <p className="party-banner party-banner--success" role="status">
            {t("voice.cleared", { count: removed })}
          </p>
        ) : null}
        <ConfirmModal
          open={confirming}
          tone="danger"
          busy={clearing}
          title={t("voice.clearTitle")}
          description={t("voice.clearHint")}
          confirmLabel={t("voice.clear")}
          cancelLabel={t("voice.clearCancel")}
          onConfirm={() => void clear()}
          onCancel={() => setConfirming(false)}
        />
      </section>
    </div>
  );
}
