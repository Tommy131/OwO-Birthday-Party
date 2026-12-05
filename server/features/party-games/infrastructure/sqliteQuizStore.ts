import type { DatabaseSync } from "node:sqlite";
import { QUIZ_SCHEMA_VERSION, type QuizDraft, type QuizQuestion } from "../../../../src/domain/quiz.js";
import type { Logger } from "../../../framework/logger.js";

interface Row {
  id: string;
  body_json: string;
}

/** A row of an unknown shape is left in place and skipped, so one bad row cannot stop the quiz. */
function parseRow(row: Row): QuizQuestion | null {
  try {
    const { schemaVersion, ...body } = JSON.parse(row.body_json) as QuizDraft & {
      schemaVersion?: number;
    };
    const readable =
      schemaVersion === QUIZ_SCHEMA_VERSION &&
      Array.isArray(body.options) &&
      Array.isArray(body.correctIndexes) &&
      Boolean(body.question) &&
      Boolean(body.funFact);
    return readable ? { ...body, id: row.id } : null;
  } catch {
    return null;
  }
}

const serialize = (draft: QuizDraft) =>
  JSON.stringify({ schemaVersion: QUIZ_SCHEMA_VERSION, ...draft });

/** The host's own questions. They exist only in the database, never in the repository. */
export class SqliteQuizStore {
  constructor(
    private readonly db: DatabaseSync,
    private readonly logger: Logger
  ) {}

  list(): QuizQuestion[] {
    const rows = this.db
      .prepare("SELECT id, body_json FROM quiz_questions ORDER BY position")
      .all() as unknown as Row[];
    return rows.flatMap((row) => {
      const question = parseRow(row);
      if (!question) this.logger.warn("Skipped an unreadable quiz question", { id: row.id });
      return question ? [question] : [];
    });
  }

  /** All of them or none. */
  insertAll(items: ReadonlyArray<{ id: string; draft: QuizDraft }>): void {
    const insert = this.db.prepare(
      `INSERT INTO quiz_questions (id, position, body_json, updated_at)
       VALUES (?, (SELECT COALESCE(MAX(position), 0) + 1 FROM quiz_questions), ?, ?)`
    );
    const now = new Date().toISOString();
    this.db.exec("BEGIN");
    try {
      for (const { id, draft } of items) insert.run(id, serialize(draft), now);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  update(id: string, draft: QuizDraft): boolean {
    const result = this.db
      .prepare("UPDATE quiz_questions SET body_json = ?, updated_at = ? WHERE id = ?")
      .run(serialize(draft), new Date().toISOString(), id);
    return result.changes > 0;
  }

  delete(id: string): boolean {
    return this.db.prepare("DELETE FROM quiz_questions WHERE id = ?").run(id).changes > 0;
  }
}
