/** The questions the birthday host writes for the quiz, as the host's page and the server see them. */
import type { SupportedLocale } from "./types.js";

/** Version of a stored question and of the import file. */
export const QUIZ_SCHEMA_VERSION = 1;

export const QUIZ_LIMITS = {
  questions: 50,
  minOptions: 2,
  maxOptions: 6,
  questionLength: 200,
  optionLength: 100,
  funFactLength: 200,
} as const;

/** Only the base language has to be filled in; the others fall back to it. */
export type QuizText = Partial<Record<SupportedLocale, string>>;

export interface QuizDraft {
  baseLocale: SupportedLocale;
  multiple: boolean;
  question: QuizText;
  options: QuizText[];
  correctIndexes: number[];
  funFact: QuizText;
}

export interface QuizQuestion extends QuizDraft {
  id: string;
}
