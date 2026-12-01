/** Party feedback: the fixed questions, answer validation and the summary. No IO here. */
export type QuestionType = "rating" | "single" | "multi" | "text";
export type RsvpParticipationKind = "dinner" | "games_only";

export interface FeedbackQuestion {
  id: string;
  type: QuestionType;
  required: boolean;
  /** Only asked of guests who join the dinner. */
  dinnerOnly?: boolean | undefined;
  options?: string[] | undefined;
  maxLength?: number | undefined;
}

export type FeedbackAnswer = number | string | string[];
export type FeedbackAnswers = Record<string, FeedbackAnswer>;

export const RATING_MAX = 5;

/** The questions this guest is asked. */
export function questionsFor(
  questions: readonly FeedbackQuestion[],
  participation: RsvpParticipationKind
): FeedbackQuestion[] {
  return questions.filter((q) => !(q.dinnerOnly && participation === "games_only"));
}

export type ValidationResult =
  | { ok: true; answers: FeedbackAnswers }
  | { ok: false; reason: string };

/** Keeps only valid answers; any unknown question, bad option or missing required answer fails. */
export function validateAnswers(
  raw: unknown,
  questions: readonly FeedbackQuestion[],
  participation: RsvpParticipationKind
): ValidationResult {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { ok: false, reason: "answers must be an object" };
  }
  const input = raw as Record<string, unknown>;
  const asked = questionsFor(questions, participation);
  const askedIds = new Set(asked.map((q) => q.id));
  for (const key of Object.keys(input)) {
    if (!askedIds.has(key)) return { ok: false, reason: `unknown question ${key}` };
  }

  const answers: FeedbackAnswers = {};
  for (const q of asked) {
    const value = input[q.id];
    const empty =
      value === undefined ||
      value === null ||
      value === "" ||
      (Array.isArray(value) && value.length === 0);
    if (empty) {
      if (q.required) return { ok: false, reason: `missing ${q.id}` };
      continue;
    }
    switch (q.type) {
      case "rating":
        if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > RATING_MAX) {
          return { ok: false, reason: `bad rating ${q.id}` };
        }
        answers[q.id] = value as number;
        break;
      case "single":
        if (typeof value !== "string" || !q.options?.includes(value)) {
          return { ok: false, reason: `bad option ${q.id}` };
        }
        answers[q.id] = value;
        break;
      case "multi":
        if (
          !Array.isArray(value) ||
          !value.every((v) => typeof v === "string" && q.options?.includes(v))
        ) {
          return { ok: false, reason: `bad options ${q.id}` };
        }
        answers[q.id] = [...new Set(value as string[])];
        break;
      case "text": {
        if (typeof value !== "string" || value.length > (q.maxLength ?? 1000)) {
          return { ok: false, reason: `bad text ${q.id}` };
        }
        const text = value.trim();
        if (text) answers[q.id] = text;
        break;
      }
    }
  }
  return { ok: true, answers };
}

export interface QuestionSummary {
  type: QuestionType;
  /** Guests who answered this question. */
  count: number;
  average?: number;
  /** Index 0 = one star. */
  distribution?: number[];
  /** Option id to how many chose it. */
  options?: Record<string, number>;
}

export function summarize(
  questions: readonly FeedbackQuestion[],
  responses: ReadonlyArray<FeedbackAnswers>
): Record<string, QuestionSummary> {
  const out: Record<string, QuestionSummary> = {};
  for (const q of questions) {
    const given = responses.map((r) => r[q.id]).filter((v) => v !== undefined);
    const entry: QuestionSummary = { type: q.type, count: given.length };
    if (q.type === "rating") {
      const dist = Array<number>(RATING_MAX).fill(0);
      let sum = 0;
      for (const v of given as number[]) {
        dist[v - 1] = (dist[v - 1] ?? 0) + 1;
        sum += v;
      }
      entry.distribution = dist;
      entry.average = given.length ? Math.round((sum / given.length) * 10) / 10 : 0;
    } else if (q.type === "single" || q.type === "multi") {
      const counts: Record<string, number> = Object.fromEntries(
        (q.options ?? []).map((o) => [o, 0])
      );
      for (const v of given) {
        for (const o of Array.isArray(v) ? v : [v as string]) counts[o] = (counts[o] ?? 0) + 1;
      }
      entry.options = counts;
    }
    out[q.id] = entry;
  }
  return out;
}
