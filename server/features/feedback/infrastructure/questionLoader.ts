import fs from "node:fs";
import path from "node:path";
import type { FeedbackQuestion } from "../domain/feedback.js";

const TYPES = new Set(["rating", "single", "multi", "text"]);

/** Reads the fixed question list; fails at startup if the file is broken. */
export function loadFeedbackQuestions(
  dir = path.resolve(process.cwd(), "data/feedback")
): FeedbackQuestion[] {
  const parsed = JSON.parse(fs.readFileSync(path.join(dir, "questions.json"), "utf8")) as {
    schemaVersion?: number;
    questions?: FeedbackQuestion[];
  };
  if (parsed.schemaVersion !== 1 || !Array.isArray(parsed.questions)) {
    throw new Error("data/feedback/questions.json: unsupported schema");
  }
  const seen = new Set<string>();
  for (const q of parsed.questions) {
    const choice = q.type === "single" || q.type === "multi";
    if (
      !q.id ||
      seen.has(q.id) ||
      !TYPES.has(q.type) ||
      (choice && !(q.options && q.options.length > 0))
    ) {
      throw new Error(`data/feedback/questions.json: invalid question ${String(q.id)}`);
    }
    seen.add(q.id);
  }
  return parsed.questions;
}
