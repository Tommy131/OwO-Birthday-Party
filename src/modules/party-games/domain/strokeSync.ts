/**
 * Keeps one player's canvas operations in order on their way to the server, and tells which
 * incoming operations are only the echo of what this screen already applied.
 */
import { applyCanvasOp, type CanvasOp, type DrawingStroke } from "@domain/drawing";

/**
 * - `owner`: only this screen draws on the canvas (the drawer), so every incoming op is an echo.
 * - `shared`: several people draw on one canvas, this viewer included.
 * - `viewer`: this screen only watches.
 */
export type CanvasRole = "owner" | "shared" | "viewer";

export function isOwnEcho(op: CanvasOp, role: CanvasRole, userId: string): boolean {
  if (role === "owner") return true;
  if (role === "viewer" || !userId) return false;
  const author = op.op === "upsert_stroke" ? op.stroke.authorUserId : op.authorUserId;
  return author === userId;
}

/** Adds the strokes still on their way to the server on top of an older server snapshot. */
export function rebaseStrokes(
  server: readonly DrawingStroke[],
  pending: readonly CanvasOp[],
  maxStrokes?: number
): DrawingStroke[] {
  // Undo and clear are not repeated: the snapshot may already contain them.
  return pending.reduce<DrawingStroke[]>(
    (strokes, op) =>
      op.op === "upsert_stroke" ? applyCanvasOp(strokes, op, maxStrokes) : strokes,
    [...server]
  );
}

export type SendOutcome = "ok" | "retry" | "rejected";

export interface StrokeSender {
  push(op: CanvasOp): void;
  pending(): CanvasOp[];
  clear(): void;
}

const MAX_RETRIES = 2;

/** One request at a time, so a half-drawn stroke can never overwrite the finished one. */
export function createStrokeSender(
  send: (op: CanvasOp) => Promise<SendOutcome>,
  onFail: () => void,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((done) => setTimeout(done, ms))
): StrokeSender {
  let queue: CanvasOp[] = [];
  let inFlight: CanvasOp | null = null;
  /** Set when the canvas changed while a request was still on its way. */
  let stale = false;

  const pump = async (): Promise<void> => {
    if (inFlight) return;
    while (queue.length > 0) {
      const op = queue.shift()!;
      inFlight = op;
      stale = false;
      let outcome = await send(op);
      for (let i = 1; outcome === "retry" && i <= MAX_RETRIES && !stale; i += 1) {
        await wait(400 * i);
        outcome = await send(op);
      }
      if (outcome === "retry" && !stale) onFail();
      inFlight = null;
    }
  };

  return {
    push(op) {
      const last = queue[queue.length - 1];
      // A newer version of a stroke that has not left yet simply replaces the older one.
      if (
        op.op === "upsert_stroke" &&
        last?.op === "upsert_stroke" &&
        last.stroke.id === op.stroke.id
      ) {
        queue[queue.length - 1] = op;
      } else {
        queue.push(op);
      }
      void pump();
    },
    pending: () => (inFlight && !stale ? [inFlight, ...queue] : [...queue]),
    clear() {
      queue = [];
      stale = true;
    },
  };
}
