import { useCallback, useEffect, useState, type FormEvent } from "react";
import type {
  FeedbackAnswerMap,
  FeedbackFormView,
  FeedbackQuestionView,
} from "@domain/feedbackViews";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import { apiFetch } from "@app/apiClient";
import "./feedback.css";
import { PageHeader } from "@core/ui/PageHeader";

interface FeedbackPageProps {
  locale: SupportedLocale;
}

const RATINGS = [1, 2, 3, 4, 5] as const;
/** Unsent answers survive a trip to another page (the page remounts on every switch). */
const DRAFT_KEY = "owo.feedback.draft";

function readDraft(): { answers: FeedbackAnswerMap; anonymous: boolean } | null {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    return raw ? (JSON.parse(raw) as { answers: FeedbackAnswerMap; anonymous: boolean }) : null;
  } catch {
    return null;
  }
}

export function FeedbackPage({ locale }: FeedbackPageProps) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const [form, setForm] = useState<FeedbackFormView | null>(null);
  const [answers, setAnswers] = useState<FeedbackAnswerMap>({});
  const [anonymous, setAnonymous] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await apiFetch<FeedbackFormView>("/api/feedback");
    if (!res.ok) {
      setErrorMsg(errorText(locale, res.error));
      return;
    }
    setForm(res.data);
    const draft = readDraft();
    if (draft) {
      setAnswers(draft.answers);
      setAnonymous(draft.anonymous);
    } else if (res.data.mine) {
      setAnswers(res.data.mine.answers);
      setAnonymous(res.data.mine.anonymous);
    }
    setHydrated(true);
  }, [locale]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      if (saved) window.sessionStorage.removeItem(DRAFT_KEY);
      else window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ answers, anonymous }));
    } catch {
      // Storage can be blocked; the form still works, it just forgets on navigation.
    }
  }, [answers, anonymous, saved, hydrated]);

  useEffect(() => {
    void load();
  }, [load]);

  const setAnswer = (id: string, value: FeedbackAnswerMap[string] | undefined) => {
    setSaved(false);
    setAnswers((prev) => {
      const next = { ...prev };
      if (value === undefined || value === "" || (Array.isArray(value) && value.length === 0)) {
        delete next[id];
      } else {
        next[id] = value;
      }
      return next;
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    const res = await apiFetch<{ saved: true }>("/api/feedback", {
      method: "PUT",
      body: JSON.stringify({ answers, anonymous }),
    });
    setSaving(false);
    if (!res.ok) {
      setErrorMsg(errorText(locale, res.error));
      return;
    }
    setSaved(true);
    void load();
  };

  const renderQuestion = (q: FeedbackQuestionView) => {
    const label = (
      <>
        {t(`feedback.q.${q.id}`)}{" "}
        <span className="feedback-flag">
          {q.required ? `* ${t("feedback.required")}` : `(${t("feedback.optional")})`}
        </span>
      </>
    );
    const value = answers[q.id];

    if (q.type === "rating") {
      return (
        <fieldset className="feedback-q" key={q.id}>
          <legend className="party-label">{label}</legend>
          <div className="feedback-scale">
            {RATINGS.map((n) => (
              <label
                key={n}
                className={`feedback-pill ${value === n ? "feedback-pill--active" : ""}`}
              >
                <input
                  type="radio"
                  className="party-visually-hidden"
                  name={`fb-${q.id}`}
                  checked={value === n}
                  onChange={() => setAnswer(q.id, n)}
                />
                <span aria-hidden="true">{"★".repeat(n)}</span>
                <span className="party-visually-hidden">{t("feedback.starsValue", { n })}</span>
              </label>
            ))}
          </div>
        </fieldset>
      );
    }

    if (q.type === "single" || q.type === "multi") {
      const multi = q.type === "multi";
      const picked = multi ? ((value as string[] | undefined) ?? []) : [];
      return (
        <fieldset className="feedback-q" key={q.id}>
          <legend className="party-label">{label}</legend>
          <div className="feedback-options">
            {(q.options ?? []).map((opt) => {
              const active = multi ? picked.includes(opt) : value === opt;
              return (
                <label
                  key={opt}
                  className={`feedback-pill ${active ? "feedback-pill--active" : ""}`}
                >
                  <input
                    type={multi ? "checkbox" : "radio"}
                    className="party-visually-hidden"
                    name={`fb-${q.id}`}
                    checked={active}
                    onChange={() =>
                      setAnswer(
                        q.id,
                        multi ? (active ? picked.filter((p) => p !== opt) : [...picked, opt]) : opt
                      )
                    }
                  />
                  <span>{t(`feedback.opt.${q.id}.${opt}`)}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      );
    }

    return (
      <div className="party-field" key={q.id}>
        <label htmlFor={`fb-${q.id}`} className="party-label">
          {label}
        </label>
        {(q.maxLength ?? 0) > 300 ? (
          <textarea
            id={`fb-${q.id}`}
            className="party-textarea"
            maxLength={q.maxLength}
            value={typeof value === "string" ? value : ""}
            onChange={(e) => setAnswer(q.id, e.target.value)}
          />
        ) : (
          <input
            id={`fb-${q.id}`}
            type="text"
            className="party-input"
            maxLength={q.maxLength}
            value={typeof value === "string" ? value : ""}
            onChange={(e) => setAnswer(q.id, e.target.value)}
          />
        )}
      </div>
    );
  };

  if (!form) {
    return (
      <div className="party-container">
        <section className="party-card" aria-busy={!errorMsg}>
          {errorMsg ? (
            <p className="party-banner party-banner--error" role="alert">
              {errorMsg}
            </p>
          ) : (
            <p role="status">{t("common.loading")}</p>
          )}
        </section>
      </div>
    );
  }

  const unavailable = !form.eligible
    ? "feedback.notAttendingNotice"
    : !form.open
      ? "feedback.closedNotice"
      : null;

  return (
    <div className="party-container">
      <PageHeader title={t("feedback.title")} />
      <section className="party-card">
        {unavailable ? (
          <p className="party-banner" role="status">
            {t(unavailable)}
          </p>
        ) : (
          <form className="feedback-form" onSubmit={(e) => void handleSubmit(e)}>
            <p className="party-muted">{t("feedback.intro")}</p>
            {form.questions.map(renderQuestion)}

            <label className="feedback-anon">
              <input
                type="checkbox"
                checked={anonymous}
                onChange={(e) => {
                  setSaved(false);
                  setAnonymous(e.target.checked);
                }}
              />
              <span>{t("feedback.anonymous")}</span>
            </label>

            {errorMsg ? (
              <p className="party-banner party-banner--error" role="alert">
                {errorMsg}
              </p>
            ) : null}
            {saved ? (
              <p className="party-banner party-banner--success" role="status">
                {t("feedback.saved")}
              </p>
            ) : null}
            <button type="submit" className="party-btn party-btn--primary" disabled={saving}>
              {form.mine ? t("feedback.update") : t("feedback.submit")}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
