/** Party feedback contract shared by the server and the client. No React or IO here. */
export type FeedbackQuestionType = "rating" | "single" | "multi" | "text";
export type FeedbackParticipation = "dinner" | "games_only";

export interface FeedbackQuestionView {
  id: string;
  type: FeedbackQuestionType;
  required: boolean;
  options?: string[];
  maxLength?: number;
}

export type FeedbackAnswerValue = number | string | string[];
export type FeedbackAnswerMap = Record<string, FeedbackAnswerValue>;

export interface FeedbackFormView {
  open: boolean;
  eligible: boolean;
  participation: FeedbackParticipation | null;
  questions: FeedbackQuestionView[];
  mine: { anonymous: boolean; answers: FeedbackAnswerMap } | null;
}

export interface FeedbackQuestionSummary {
  type: FeedbackQuestionType;
  count: number;
  average?: number;
  distribution?: number[];
  options?: Record<string, number>;
}

export interface HostFeedbackView {
  open: boolean;
  total: number;
  questions: FeedbackQuestionView[];
  summary: Record<string, FeedbackQuestionSummary>;
  responses: Array<{
    id: string;
    /** `null` for anonymous answers. */
    name: string | null;
    participation: FeedbackParticipation;
    answers: FeedbackAnswerMap;
    updatedAt: string;
  }>;
}
