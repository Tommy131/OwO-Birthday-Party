import { useEffect, useRef, useState, type FormEvent } from "react";
import { QUIZ_LIMITS, type QuizDraft, type QuizText } from "@domain/quiz";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer, SUPPORTED_LOCALES } from "@core/i18n/localizer";
import { PartyIcon } from "@core/ui/icons";

interface QuizQuestionFormProps {
  locale: SupportedLocale;
  title: string;
  draft: QuizDraft;
  busy: boolean;
  /** Why the last save failed; what was typed stays. */
  error: string | null;
  onChange: (draft: QuizDraft) => void;
  onSubmit: (event: FormEvent) => void;
  onCancel: () => void;
}

/** One question: the base language is required, the other languages are optional. */
export function QuizQuestionForm({
  locale,
  title,
  draft,
  busy,
  error,
  onChange,
  onSubmit,
  onCancel,
}: QuizQuestionFormProps) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const [language, setLanguage] = useState(draft.baseLocale);
  const heading = useRef<HTMLHeadingElement | null>(null);
  const isBase = language === draft.baseLocale;

  // The form opens below the list: move there, without opening a phone's keyboard.
  useEffect(() => {
    heading.current?.focus();
  }, []);

  const write = (text: QuizText, value: string): QuizText => ({ ...text, [language]: value });
  const placeholder = (text: QuizText) => (isBase ? "" : (text[draft.baseLocale] ?? ""));

  const setMultiple = (multiple: boolean) =>
    onChange({
      ...draft,
      multiple,
      correctIndexes: multiple ? draft.correctIndexes : draft.correctIndexes.slice(0, 1),
    });

  const toggleCorrect = (index: number) =>
    onChange({
      ...draft,
      correctIndexes: !draft.multiple
        ? [index]
        : draft.correctIndexes.includes(index)
          ? draft.correctIndexes.filter((i) => i !== index)
          : [...draft.correctIndexes, index],
    });

  const removeOption = (index: number) =>
    onChange({
      ...draft,
      options: draft.options.filter((_, i) => i !== index),
      correctIndexes: draft.correctIndexes
        .filter((i) => i !== index)
        .map((i) => (i > index ? i - 1 : i)),
    });

  const complete =
    Boolean(draft.question[draft.baseLocale]?.trim()) &&
    draft.options.every((option) => option[draft.baseLocale]?.trim()) &&
    draft.correctIndexes.length > 0;

  return (
    <section className="party-card" aria-labelledby="quiz-form-title">
      <h2 ref={heading} id="quiz-form-title" className="party-h2" tabIndex={-1}>
        {title}
      </h2>
      <form className="party-form" onSubmit={onSubmit}>

      <fieldset className="party-fieldset">
        <legend className="party-legend">{t("quiz.type")}</legend>
        {[false, true].map((multiple) => (
          <label key={String(multiple)} className="party-radio-card">
            <input
              type="radio"
              name="quiz-type"
              checked={draft.multiple === multiple}
              onChange={() => setMultiple(multiple)}
            />
            <span>{t(multiple ? "quiz.multipleHint" : "quiz.singleHint")}</span>
          </label>
        ))}
      </fieldset>

      <div className="party-field">
        <label className="party-label" htmlFor="quiz-base">
          {t("quiz.baseLanguage")}
        </label>
        <select
          id="quiz-base"
          className="party-select"
          value={draft.baseLocale}
          onChange={(event) => {
            const baseLocale = event.target.value as SupportedLocale;
            onChange({ ...draft, baseLocale });
            setLanguage(baseLocale);
          }}
        >
          {SUPPORTED_LOCALES.map(({ code, nativeLabel }) => (
            <option key={code} value={code}>
              {nativeLabel}
            </option>
          ))}
        </select>
      </div>

      <div className="party-field">
        <span className="party-label">{t("quiz.editingLanguage")}</span>
        <div className="party-row" role="group" aria-label={t("quiz.editingLanguage")}>
          {SUPPORTED_LOCALES.map(({ code, nativeLabel }) => (
            <button
              key={code}
              type="button"
              className={`party-chip${language === code ? " party-chip--active" : ""}`}
              aria-pressed={language === code}
              onClick={() => setLanguage(code)}
            >
              {nativeLabel}
            </button>
          ))}
        </div>
        {isBase ? null : <p className="party-caption">{t("quiz.fallbackHint")}</p>}
      </div>

      <div className="party-field">
        <label className="party-label" htmlFor="quiz-question">
          {t("quiz.question")}
        </label>
        <input
          id="quiz-question"
          className="party-input"
          lang={language}
          maxLength={QUIZ_LIMITS.questionLength}
          value={draft.question[language] ?? ""}
          placeholder={placeholder(draft.question)}
          onChange={(event) =>
            onChange({ ...draft, question: write(draft.question, event.target.value) })
          }
        />
      </div>

      <fieldset className="party-fieldset">
        <legend className="party-legend">{t("quiz.options")}</legend>
        {draft.options.map((option, index) => (
          <div key={index} className="quiz-option">
            <label className="quiz-option__correct">
              <input
                type={draft.multiple ? "checkbox" : "radio"}
                name="quiz-correct"
                checked={draft.correctIndexes.includes(index)}
                onChange={() => toggleCorrect(index)}
              />
              <span className="party-visually-hidden">
                {t("quiz.markCorrect", { number: index + 1 })}
              </span>
            </label>
            <input
              className="party-input"
              lang={language}
              aria-label={t("quiz.option", { number: index + 1 })}
              maxLength={QUIZ_LIMITS.optionLength}
              value={option[language] ?? ""}
              placeholder={placeholder(option) || t("quiz.option", { number: index + 1 })}
              onChange={(event) =>
                onChange({
                  ...draft,
                  options: draft.options.map((o, i) =>
                    i === index ? write(o, event.target.value) : o
                  ),
                })
              }
            />
            <button
              type="button"
              className="party-chip"
              aria-label={t("quiz.removeOption", { number: index + 1 })}
              disabled={draft.options.length <= QUIZ_LIMITS.minOptions}
              onClick={() => removeOption(index)}
            >
              <PartyIcon name="close" size={16} />
            </button>
          </div>
        ))}
        <button
          type="button"
          className="party-chip"
          disabled={draft.options.length >= QUIZ_LIMITS.maxOptions}
          onClick={() => onChange({ ...draft, options: [...draft.options, {}] })}
        >
          {t("quiz.addOption")}
        </button>
      </fieldset>

      <div className="party-field">
        <label className="party-label" htmlFor="quiz-fact">
          {t("quiz.funFact")}
        </label>
        <textarea
          id="quiz-fact"
          className="party-textarea"
          lang={language}
          maxLength={QUIZ_LIMITS.funFactLength}
          value={draft.funFact[language] ?? ""}
          placeholder={placeholder(draft.funFact)}
          onChange={(event) =>
            onChange({ ...draft, funFact: write(draft.funFact, event.target.value) })
          }
        />
      </div>

      {complete ? null : <p className="party-muted">{t("quiz.incomplete")}</p>}
      {error ? (
        <p className="party-banner party-banner--error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="party-row">
        <button type="submit" className="party-btn party-btn--primary" disabled={busy || !complete}>
          {busy ? t("common.sending") : t("quiz.save")}
        </button>
        <button type="button" className="party-btn" disabled={busy} onClick={onCancel}>
          {t("common.cancel")}
        </button>
      </div>
      </form>
    </section>
  );
}
