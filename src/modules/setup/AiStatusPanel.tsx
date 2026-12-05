import { useCallback, useEffect, useState } from "react";
import type { AiServiceStatus, SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import { apiFetch } from "@app/apiClient";
import { PartyIcon } from "@core/ui/icons";

const REFRESH_MS = 30_000;

/** Whether the owo-ai-studio gateway answers, for speech and for the language model. */
export function AiStatusPanel({ locale, active }: { locale: SupportedLocale; active: boolean }) {
  const [status, setStatus] = useState<AiServiceStatus | null>(null);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);

  const check = useCallback(async () => {
    setChecking(true);
    const res = await apiFetch<AiServiceStatus>("/api/ai-host/status");
    setChecking(false);
    if (!res.ok) {
      // An old answer would claim a connection nobody has just seen.
      setStatus(null);
      return setError(errorText(locale, res.error));
    }
    setError(null);
    setStatus(res.data);
    setCheckedAt(new Date());
  }, [locale]);

  // Only asked while the tab is open.
  useEffect(() => {
    if (!active) return;
    void check();
    const timer = window.setInterval(() => void check(), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [active, check]);

  const services = status
    ? [
        { id: "speech", ...status.cosyVoice, detail: status.cosyVoice.baseUrl },
        {
          id: "llm",
          ...status.localLlm,
          detail: `${status.localLlm.baseUrl} · ${status.localLlm.model}`,
        },
      ]
    : [];

  return (
    <section className="party-card">
      <h2 className="party-h2">
        <PartyIcon name="monitor" size={20} /> {t("aiStatus.title")}
      </h2>
      <p className="party-muted">{t("aiStatus.hint")}</p>
      {error ? (
        <p className="party-banner party-banner--error" role="alert">
          {error}
        </p>
      ) : null}
      {status ? (
        <ul className="party-list" aria-live="polite">
          {services.map((service) => {
            const state = !service.enabled ? "off" : service.reachable ? "ok" : "down";
            const tone = { off: "", ok: " party-badge--ok", down: " party-badge--warn" }[state];
            return (
              <li key={service.id} className="party-list__item">
                <span className="party-field">
                  <strong>{t(`aiStatus.${service.id}`)}</strong>
                  <span className="party-muted party-mono">{service.detail}</span>
                </span>
                <span className={`party-badge${tone}`}>{t(`aiStatus.${state}`)}</span>
              </li>
            );
          })}
        </ul>
      ) : error ? null : (
        <p role="status">{t("aiStatus.checking")}</p>
      )}
      <div className="party-row">
        <button type="button" className="party-btn" disabled={checking} onClick={() => void check()}>
          {t(checking ? "aiStatus.checking" : "aiStatus.check")}
        </button>
        {checkedAt ? (
          <span className="party-muted">
            {t("aiStatus.checkedAt", { time: checkedAt.toLocaleTimeString(locale) })}
          </span>
        ) : null}
      </div>
    </section>
  );
}
