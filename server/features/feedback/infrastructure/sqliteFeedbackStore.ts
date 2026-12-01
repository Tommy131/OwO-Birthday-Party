import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { FeedbackAnswers, RsvpParticipationKind } from "../domain/feedback.js";

export interface FeedbackRow {
  id: string;
  userId: string;
  displayName: string;
  participation: RsvpParticipationKind;
  anonymous: boolean;
  answers: FeedbackAnswers;
  updatedAt: string;
}

function kind(value: string): RsvpParticipationKind {
  return value === "games_only" ? "games_only" : "dinner";
}

export class SqliteFeedbackStore {
  constructor(private readonly db: DatabaseSync) {}

  /** The guest's confirmed RSVP for the most recent party; `null` when they are not attending. */
  findAttendance(
    userId: string
  ): { invitationId: string; participation: RsvpParticipationKind } | null {
    const row = this.db
      .prepare(
        `SELECT r.invitation_id, r.participation
         FROM rsvps r JOIN invitations i ON i.id = r.invitation_id
         WHERE r.user_id = ? AND r.status = 'attending'
         ORDER BY i.event_time_utc DESC LIMIT 1`
      )
      .get(userId) as { invitation_id: string; participation: string } | undefined;
    return row ? { invitationId: row.invitation_id, participation: kind(row.participation) } : null;
  }

  upsert(input: {
    invitationId: string;
    userId: string;
    anonymous: boolean;
    answers: FeedbackAnswers;
  }): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO feedback_responses (id, invitation_id, user_id, anonymous, answers_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (invitation_id, user_id) DO UPDATE SET
           anonymous = excluded.anonymous,
           answers_json = excluded.answers_json,
           updated_at = excluded.updated_at`
      )
      .run(
        randomUUID(),
        input.invitationId,
        input.userId,
        input.anonymous ? 1 : 0,
        JSON.stringify(input.answers),
        now,
        now
      );
  }

  findMine(
    invitationId: string,
    userId: string
  ): { anonymous: boolean; answers: FeedbackAnswers } | null {
    const row = this.db
      .prepare(
        "SELECT anonymous, answers_json FROM feedback_responses WHERE invitation_id = ? AND user_id = ?"
      )
      .get(invitationId, userId) as { anonymous: number; answers_json: string } | undefined;
    return row
      ? { anonymous: row.anonymous === 1, answers: JSON.parse(row.answers_json) as FeedbackAnswers }
      : null;
  }

  /** Responses to the parties of one host. */
  listForHost(hostUserId: string): FeedbackRow[] {
    const rows = this.db
      .prepare(
        `SELECT f.id, f.user_id, f.anonymous, f.answers_json, f.updated_at,
                u.display_name, COALESCE(r.participation, 'dinner') AS participation
         FROM feedback_responses f
         JOIN invitations i ON i.id = f.invitation_id
         JOIN users u ON u.id = f.user_id
         LEFT JOIN rsvps r ON r.invitation_id = f.invitation_id AND r.user_id = f.user_id
         WHERE i.host_user_id = ?
         ORDER BY f.updated_at DESC`
      )
      .all(hostUserId) as unknown as Array<{
      id: string;
      user_id: string;
      anonymous: number;
      answers_json: string;
      updated_at: string;
      display_name: string;
      participation: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      displayName: r.display_name,
      participation: kind(r.participation),
      anonymous: r.anonymous === 1,
      answers: JSON.parse(r.answers_json) as FeedbackAnswers,
      updatedAt: r.updated_at,
    }));
  }
}
