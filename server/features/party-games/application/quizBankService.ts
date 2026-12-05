import { randomUUID } from "node:crypto";
import { QUIZ_LIMITS, type QuizDraft, type QuizQuestion } from "../../../../src/domain/quiz.js";
import type { TriviaQuestionItem } from "../../../../src/domain/types.js";
import type { Logger } from "../../../framework/logger.js";
import { appError, err, ok, type Result } from "../../../framework/result.js";
import { normalizeQuizDraft, quizFingerprint, toTriviaQuestion } from "../domain/quiz.js";
import type { SqliteQuizStore } from "../infrastructure/sqliteQuizStore.js";

function quizError(reason: string, status: 400 | 404 | 409) {
  const code = status === 404 ? "NOT_FOUND" : status === 400 ? "VALIDATION_ERROR" : "CONFLICT";
  return err(appError(code, `quiz.error.${reason}`, `Quiz request rejected: ${reason}`, status));
}

export class QuizBankService {
  constructor(
    private readonly store: SqliteQuizStore,
    private readonly logger: Logger
  ) {}

  list(): QuizQuestion[] {
    return this.store.list();
  }

  /** What the next match asks; empty while the host has not written any question. */
  playable(): TriviaQuestionItem[] {
    return this.store.list().map(toTriviaQuestion);
  }

  /**
   * All or nothing, so a bad entry in an import never leaves half of the file behind.
   * A question that is already there is not added again: a retried request changes nothing.
   */
  add(drafts: readonly QuizDraft[]): Result<QuizQuestion[]> {
    const existing = this.store.list();
    const known = new Set(existing.map(quizFingerprint));
    const fresh: QuizDraft[] = [];
    for (const draft of drafts) {
      const result = normalizeQuizDraft(draft);
      if (!result.ok) return quizError(result.reason, 400);
      const fingerprint = quizFingerprint(result.draft);
      if (known.has(fingerprint)) continue;
      known.add(fingerprint);
      fresh.push(result.draft);
    }
    if (existing.length + fresh.length > QUIZ_LIMITS.questions) return quizError("tooMany", 409);
    this.store.insertAll(fresh.map((draft) => ({ id: randomUUID(), draft })));
    return this.changed("added", fresh.length);
  }

  update(id: string, draft: QuizDraft): Result<QuizQuestion[]> {
    const result = normalizeQuizDraft(draft);
    if (!result.ok) return quizError(result.reason, 400);
    if (!this.store.update(id, result.draft)) return quizError("notFound", 404);
    return this.changed("updated", 1);
  }

  remove(id: string): Result<QuizQuestion[]> {
    if (!this.store.delete(id)) return quizError("notFound", 404);
    return this.changed("removed", 1);
  }

  /** The log records that something changed, never the questions or answers. */
  private changed(change: "added" | "updated" | "removed", count: number): Result<QuizQuestion[]> {
    const questions = this.store.list();
    this.logger.info("Quiz questions changed", { change, count, total: questions.length });
    return ok(questions);
  }
}
