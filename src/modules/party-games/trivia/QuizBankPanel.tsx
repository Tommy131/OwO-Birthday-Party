import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  QUIZ_LIMITS,
  type QuizDraft,
  type QuizQuestion,
  type QuizText,
} from "@domain/quiz";
import type { SupportedLocale } from "@domain/types";
import { apiFetch, apiSend, type ApiResponse } from "@app/apiClient";
import { errorText } from "@core/i18n/errorText";
import { defaultLocalizer } from "@core/i18n/localizer";
import { ConfirmModal } from "@core/ui/ConfirmModal";
import { PartyIcon } from "@core/ui/icons";
import { QuizQuestionForm } from "./QuizQuestionForm";

type QuizList = { questions: QuizQuestion[] };

const emptyDraft = (baseLocale: SupportedLocale): QuizDraft => ({
  baseLocale,
  multiple: false,
  question: {},
  options: [{}, {}, {}, {}],
  correctIndexes: [],
  funFact: {},
});

const shown = (text: QuizText, locale: SupportedLocale, base: SupportedLocale) =>
  text[locale] ?? text[base] ?? "";

/** The birthday host writes the quiz here; nobody else can read it before the match. */
export function QuizBankPanel({ locale }: { locale: SupportedLocale }) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const [questions, setQuestions] = useState<QuizQuestion[] | null>(null);
  const [editing, setEditing] = useState<{ id: string | null; draft: QuizDraft } | null>(null);
  const [deleting, setDeleting] = useState<QuizQuestion | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);

  const [loadError, setLoadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const addButton = useRef<HTMLButtonElement | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const wasEditing = useRef(false);

  const load = useCallback(async () => {
    setLoadError(null);
    const res = await apiFetch<QuizList>("/api/quiz/questions");
    if (res.ok) setQuestions(res.data.questions);
    else setLoadError(errorText(locale, res.error));
  }, [locale]);

  useEffect(() => {
    void load();
  }, [load]);

  // Closing the form returns focus to what opened it; the add button was removed meanwhile.
  const open = editing !== null;
  useEffect(() => {
    if (wasEditing.current && !open) {
      const target = opener.current?.isConnected ? opener.current : addButton.current;
      target?.focus();
    }
    wasEditing.current = open;
  }, [open]);

  const edit = (next: { id: string | null; draft: QuizDraft }) => {
    opener.current = document.activeElement as HTMLElement | null;
    setMessage(null);
    setFormError(null);
    setEditing(next);
  };

  /** Sends one change; the list is the server's answer. Returns the reason when it failed. */
  const request = async (send: () => Promise<ApiResponse<QuizList>>, done: string) => {
    setBusy(true);
    setMessage(null);
    const res = await send();
    setBusy(false);
    if (!res.ok) return errorText(locale, res.error);
    setQuestions(res.data.questions);
    setMessage({ error: false, text: done });
    return null;
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    const { id, draft } = editing;
    setFormError(null);
    const failed = await request(
      () =>
        id
          ? apiSend<QuizList>(`/api/quiz/questions/${id}`, "PUT", draft)
          : apiSend<QuizList>("/api/quiz/questions", "POST", draft),
      t("quiz.saved")
    );
    if (failed) setFormError(failed);
    else setEditing(null);
  };

  const importFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    let body: object;
    try {
      body = JSON.parse(await file.text()) as object;
    } catch {
      setMessage({ error: true, text: t("quiz.error.invalidFormat") });
      return;
    }
    const failed = await request(
      () => apiSend<QuizList>("/api/quiz/questions/import", "POST", body),
      t("quiz.imported")
    );
    if (failed) setMessage({ error: true, text: failed });
  };

  const remove = async () => {
    if (!deleting) return;
    const failed = await request(
      () => apiSend<QuizList>(`/api/quiz/questions/${deleting.id}`, "DELETE"),
      t("quiz.deleted")
    );
    if (failed) setMessage({ error: true, text: failed });
    setDeleting(null);
  };

  /** The stored fields without the id, which the server does not accept in a body. */
  const draftOf = ({ id: _id, ...draft }: QuizQuestion): QuizDraft => draft;
  const full = (questions?.length ?? 0) >= QUIZ_LIMITS.questions;

  return (
    <>
      <section className="party-card">
        <h2 className="party-h2">
          <PartyIcon name="notebook" size={20} /> {t("quiz.title")}
        </h2>
        <p className="party-muted">{t("quiz.hint")}</p>
        {message ? (
          <p
            className={`party-banner party-banner--${message.error ? "error" : "success"}`}
            role={message.error ? "alert" : "status"}
          >
            {message.text}
          </p>
        ) : null}
        {loadError ? (
          <div className="party-banner party-banner--error party-row" role="alert">
            <span>{loadError}</span>
            <button type="button" className="party-chip" onClick={() => void load()}>
              {t("common.retry")}
            </button>
          </div>
        ) : questions === null ? (
          <p className="party-muted" role="status">
            {t("common.loading")}
          </p>
        ) : questions.length === 0 ? (
          <p className="party-banner" role="status">
            {t("quiz.empty")}
          </p>
        ) : (
          <>
            <p className="party-muted">{t("quiz.count", { count: questions.length })}</p>
            <ul className="party-list">
              {questions.map((item, index) => (
                <li key={item.id} className="party-list__item">
                  <strong>
                    {index + 1}. {shown(item.question, locale, item.baseLocale)}
                  </strong>
                  <span className="party-badge">
                    {t(item.multiple ? "quiz.multiple" : "quiz.single")}
                  </span>
                  <span className="party-caption quiz-answer">
                    {t("quiz.answerIs", {
                      answer: item.correctIndexes
                        .map((i) => shown(item.options[i]!, locale, item.baseLocale))
                        .join(" · "),
                    })}
                  </span>
                  <span className="party-row">
                    <button
                      type="button"
                      className="party-chip"
                      disabled={busy || open}
                      onClick={() => edit({ id: item.id, draft: draftOf(item) })}
                    >
                      {t("quiz.edit")}
                    </button>
                    <button
                      type="button"
                      className="party-chip"
                      disabled={busy || open}
                      onClick={() => setDeleting(item)}
                    >
                      {t("quiz.delete")}
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
        {editing ? null : (
          <div className="party-row">
            <button
              ref={addButton}
              type="button"
              className="party-btn party-btn--primary"
              disabled={busy || full || questions === null}
              onClick={() => edit({ id: null, draft: emptyDraft(locale) })}
            >
              {t("quiz.add")}
            </button>
            <label className="party-btn quiz-import">
              {t("quiz.import")}
              <input
                type="file"
                accept="application/json,.json"
                className="party-visually-hidden"
                disabled={busy || full || questions === null}
                onChange={(event) => void importFile(event)}
              />
            </label>
          </div>
        )}
      </section>

      {editing ? (
        <QuizQuestionForm
          key={editing.id ?? "new"}
          locale={locale}
          title={t(editing.id ? "quiz.editTitle" : "quiz.addTitle")}
          draft={editing.draft}
          busy={busy}
          error={formError}
          onChange={(draft) => setEditing({ ...editing, draft })}
          onSubmit={(event) => void save(event)}
          onCancel={() => setEditing(null)}
        />
      ) : null}

      <ConfirmModal
        open={deleting !== null}
        tone="danger"
        busy={busy}
        title={t("quiz.confirmDelete")}
        description={deleting ? shown(deleting.question, locale, deleting.baseLocale) : ""}
        confirmLabel={t("quiz.delete")}
        cancelLabel={t("common.cancel")}
        onConfirm={() => void remove()}
        onCancel={() => setDeleting(null)}
      />
    </>
  );
}
