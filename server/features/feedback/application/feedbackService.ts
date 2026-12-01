import { appError, err, ok, type Result } from "../../../framework/result.js";
import type { AuthUser } from "../../auth/domain/types.js";
import type { SqliteSettingsStore } from "../../setup/infrastructure/sqliteSettingsStore.js";
import {
  questionsFor,
  summarize,
  validateAnswers,
  type FeedbackAnswers,
  type FeedbackQuestion,
  type QuestionSummary,
  type RsvpParticipationKind,
} from "../domain/feedback.js";
import type { SqliteFeedbackStore } from "../infrastructure/sqliteFeedbackStore.js";

export interface FeedbackForm {
  open: boolean;
  /** `false` for anyone who has not confirmed they are coming. */
  eligible: boolean;
  participation: RsvpParticipationKind | null;
  questions: FeedbackQuestion[];
  mine: { anonymous: boolean; answers: FeedbackAnswers } | null;
}

export interface HostFeedbackView {
  open: boolean;
  total: number;
  questions: FeedbackQuestion[];
  summary: Record<string, QuestionSummary>;
  responses: Array<{
    id: string;
    /** `null` when the guest chose to stay anonymous. */
    name: string | null;
    participation: RsvpParticipationKind;
    answers: FeedbackAnswers;
    updatedAt: string;
  }>;
}

export class FeedbackService {
  constructor(
    private readonly store: SqliteFeedbackStore,
    private readonly settings: SqliteSettingsStore,
    private readonly questions: readonly FeedbackQuestion[]
  ) {}

  getForm(user: AuthUser): FeedbackForm {
    const attendance = this.store.findAttendance(user.id);
    const participation = attendance?.participation ?? null;
    return {
      open: this.settings.getFeedbackOpen(),
      eligible: attendance !== null,
      participation,
      questions: questionsFor(this.questions, participation ?? "dinner"),
      mine: attendance ? this.store.findMine(attendance.invitationId, user.id) : null,
    };
  }

  submit(user: AuthUser, input: { answers: unknown; anonymous: boolean }): Result<{ saved: true }> {
    if (!this.settings.getFeedbackOpen()) {
      return err(appError("FORBIDDEN", "feedback.closed", "Feedback is not open yet", 403));
    }
    const attendance = this.store.findAttendance(user.id);
    if (!attendance) {
      return err(
        appError("FORBIDDEN", "feedback.notAttending", "Only confirmed guests can send feedback", 403)
      );
    }
    const checked = validateAnswers(input.answers, this.questions, attendance.participation);
    if (!checked.ok) {
      return err(appError("VALIDATION_ERROR", "feedback.invalid", checked.reason, 400));
    }
    this.store.upsert({
      invitationId: attendance.invitationId,
      userId: user.id,
      anonymous: input.anonymous,
      answers: checked.answers,
    });
    return ok({ saved: true });
  }

  listForHost(host: AuthUser): HostFeedbackView {
    const rows = this.store.listForHost(host.id);
    return {
      open: this.settings.getFeedbackOpen(),
      total: rows.length,
      questions: [...this.questions],
      summary: summarize(
        this.questions,
        rows.map((r) => r.answers)
      ),
      // Anonymity is enforced here: the name never leaves the server for anonymous answers.
      responses: rows.map((r) => ({
        id: r.id,
        name: r.anonymous ? null : r.displayName,
        participation: r.participation,
        answers: r.answers,
        updatedAt: r.updatedAt,
      })),
    };
  }

  setOpen(open: boolean): { open: boolean } {
    this.settings.setFeedbackOpen(open);
    return { open };
  }
}
