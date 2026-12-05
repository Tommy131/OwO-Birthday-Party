import { useCallback, useEffect, useState } from "react";
import type { FeedbackAnswerValue, HostFeedbackView } from "@domain/feedbackViews";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import { formatDateTime } from "@core/i18n/formatDate";
import { apiFetch } from "@app/apiClient";
import "./feedback.css";
import { PageHeader } from "@core/ui/PageHeader";

interface HostFeedbackPanelProps {
  locale: SupportedLocale;
}

export function HostFeedbackPanel({ locale }: HostFeedbackPanelProps) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const [data, setData] = useState<HostFeedbackView | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await apiFetch<HostFeedbackView>("/api/feedback/summary");
    if (res.ok) setData(res.data);
    else setErrorMsg(errorText(locale, res.error));
  }, [locale]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleOpen = async (open: boolean) => {
    const res = await apiFetch<{ open: boolean }>("/api/feedback/open", {
      method: "PUT",
      body: JSON.stringify({ open }),
    });
    if (res.ok) setData((prev) => (prev ? { ...prev, open: res.data.open } : prev));
    else setErrorMsg(errorText(locale, res.error));
  };

  const show = (qid: string, value: FeedbackAnswerValue) => {
    if (typeof value === "number") return t("feedback.starsValue", { n: value });
    if (Array.isArray(value)) return value.map((v) => t(`feedback.opt.${qid}.${v}`)).join(" · ");
    const q = data?.questions.find((item) => item.id === qid);
    return q?.type === "text" ? value : t(`feedback.opt.${qid}.${value}`);
  };

  return (
    <div className="party-container">
      <PageHeader title={t("feedback.host.title")}>
        {errorMsg ? (
          <p className="party-banner party-banner--error" role="alert">
            {errorMsg}
          </p>
        ) : null}
      </PageHeader>
      <section className="party-card">
        {data ? (
          <>
            <label className="feedback-anon">
              <input
                type="checkbox"
                checked={data.open}
                onChange={(e) => void toggleOpen(e.target.checked)}
              />
              <span>{t("feedback.host.openLabel")}</span>
            </label>
            <p className="party-muted">{t("feedback.host.openHint")}</p>
            <p role="status">{t("feedback.host.total", { count: data.total })}</p>

            {data.total === 0 ? (
              <p className="party-banner">{t("feedback.host.empty")}</p>
            ) : (
              <>
                <h2 className="party-h2">{t("feedback.host.summaryTitle")}</h2>
                <div className="feedback-summary">
                  {data.questions
                    .filter((q) => q.type !== "text")
                    .map((q) => {
                      const s = data.summary[q.id];
                      if (!s) return null;
                      return (
                        <div key={q.id} className="feedback-stat">
                          <h3 className="party-label">{t(`feedback.q.${q.id}`)}</h3>
                          {q.type === "rating" ? (
                            <>
                              <p>
                                {t("feedback.host.average", {
                                  avg: s.average ?? 0,
                                  count: s.count,
                                })}
                              </p>
                              {(s.distribution ?? []).map((n, i) => (
                                <Bar
                                  key={i}
                                  label={"★".repeat(i + 1)}
                                  value={n}
                                  max={Math.max(1, s.count)}
                                />
                              ))}
                            </>
                          ) : (
                            Object.entries(s.options ?? {}).map(([opt, n]) => (
                              <Bar
                                key={opt}
                                label={t(`feedback.opt.${q.id}.${opt}`)}
                                value={n}
                                max={Math.max(1, s.count)}
                              />
                            ))
                          )}
                        </div>
                      );
                    })}
                </div>

                <h2 className="party-h2">{t("feedback.host.answersTitle")}</h2>
                <ul className="party-list">
                  {data.responses.map((r) => (
                    <li key={r.id} className="party-list__item feedback-answer">
                      <div>
                        <strong>{r.name ?? t("feedback.host.anonymousName")}</strong>{" "}
                        <span className="party-badge">
                          {t(
                            r.participation === "games_only"
                              ? "hostInvite.participationGamesBadge"
                              : "hostInvite.participationDinnerBadge"
                          )}
                        </span>{" "}
                        <span className="party-muted">{formatDateTime(locale, r.updatedAt)}</span>
                        <dl className="feedback-dl">
                          {data.questions
                            .filter((q) => r.answers[q.id] !== undefined)
                            .map((q) => (
                              <div key={q.id}>
                                <dt className="party-muted">{t(`feedback.q.${q.id}`)}</dt>
                                <dd>{show(q.id, r.answers[q.id] as FeedbackAnswerValue)}</dd>
                              </div>
                            ))}
                        </dl>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        ) : errorMsg ? null : (
          <p role="status">{t("common.loading")}</p>
        )}
      </section>
    </div>
  );
}

function Bar({ label, value, max }: { label: string; value: number; max: number }) {
  return (
    <div className="feedback-bar">
      <span className="feedback-bar__label">{label}</span>
      <span className="feedback-bar__track" aria-hidden="true">
        <span className="feedback-bar__fill" style={{ width: `${(value / max) * 100}%` }} />
      </span>
      <span className="feedback-bar__n">{value}</span>
    </div>
  );
}
