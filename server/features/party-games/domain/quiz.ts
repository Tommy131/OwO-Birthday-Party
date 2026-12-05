/** Rules for the host's own quiz questions and how they become playable ones. */
import { QUIZ_LIMITS, type QuizDraft, type QuizQuestion, type QuizText } from "../../../../src/domain/quiz.js";
import type { LocalizedTextMap, SupportedLocale, TriviaQuestionItem } from "../../../../src/domain/types.js";

export type QuizDraftError =
  | "questionMissing"
  | "optionMissing"
  | "optionCount"
  | "correctMissing"
  | "singleOneCorrect";

function trimText(text: QuizText): QuizText {
  return Object.fromEntries(
    Object.entries(text)
      .map(([locale, value]) => [locale, value.trim()])
      .filter(([, value]) => value !== "")
  ) as QuizText;
}

export function normalizeQuizDraft(
  draft: QuizDraft
): { ok: true; draft: QuizDraft } | { ok: false; reason: QuizDraftError } {
  const question = trimText(draft.question);
  const options = draft.options.map(trimText);
  const correctIndexes = [...new Set(draft.correctIndexes)].sort((a, b) => a - b);
  if (!question[draft.baseLocale]) return { ok: false, reason: "questionMissing" };
  if (options.length < QUIZ_LIMITS.minOptions || options.length > QUIZ_LIMITS.maxOptions) {
    return { ok: false, reason: "optionCount" };
  }
  if (options.some((option) => !option[draft.baseLocale])) {
    return { ok: false, reason: "optionMissing" };
  }
  if (correctIndexes.length === 0 || correctIndexes.some((i) => i < 0 || i >= options.length)) {
    return { ok: false, reason: "correctMissing" };
  }
  if (!draft.multiple && correctIndexes.length !== 1) {
    return { ok: false, reason: "singleOneCorrect" };
  }
  return {
    ok: true,
    draft: { ...draft, question, options, correctIndexes, funFact: trimText(draft.funFact) },
  };
}

/** Equal for two drafts that would ask the same thing, so a repeated request adds nothing. */
export function quizFingerprint(draft: QuizDraft): string {
  const text = (value: QuizText) =>
    Object.entries(value).sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify([
    draft.baseLocale,
    draft.multiple,
    text(draft.question),
    draft.options.map(text),
    draft.correctIndexes,
    text(draft.funFact),
  ]);
}

export function toTriviaQuestion(item: QuizQuestion): TriviaQuestionItem {
  const text = (value: QuizText, locale: SupportedLocale) =>
    value[locale] ?? value[item.baseLocale] ?? "";
  const full = (value: QuizText): LocalizedTextMap => ({
    en: text(value, "en"),
    "zh-CN": text(value, "zh-CN"),
    de: text(value, "de"),
    id: text(value, "id"),
  });
  const optionList = (locale: SupportedLocale) => item.options.map((o) => text(o, locale));
  return {
    id: item.id,
    question: full(item.question),
    options: {
      en: optionList("en"),
      "zh-CN": optionList("zh-CN"),
      de: optionList("de"),
      id: optionList("id"),
    },
    multiple: item.multiple,
    correctIndexes: item.correctIndexes,
    funFact: full(item.funFact),
  };
}
