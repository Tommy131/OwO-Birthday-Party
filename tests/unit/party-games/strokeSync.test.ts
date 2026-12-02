import { describe, expect, it } from "vitest";
import {
  createStrokeSender,
  isOwnEcho,
  rebaseStrokes,
  type SendOutcome,
} from "../../../src/modules/party-games/domain/strokeSync.js";
import { applyCanvasOp, type CanvasOp, type DrawingStroke } from "../../../src/domain/drawing.js";

const stroke = (id: string, x = 0.1, authorUserId?: string): DrawingStroke => ({
  id,
  color: "#C2185B",
  width: 0.01,
  points: [{ x, y: 0.1 }],
  ...(authorUserId ? { authorUserId } : {}),
});
const upsert = (id: string, x?: number): CanvasOp => ({ op: "upsert_stroke", stroke: stroke(id, x) });
const tick = () => new Promise((done) => setTimeout(done, 0));

describe("canvas echo", () => {
  it("does not undo twice when the server repeats the drawer's own undo", () => {
    const before = [stroke("a"), stroke("b"), stroke("c")];
    const op: CanvasOp = { op: "undo" };
    let shown = applyCanvasOp(before, op);
    if (!isOwnEcho(op, "owner", "u1")) shown = applyCanvasOp(shown, op);
    expect(shown.map((s) => s.id)).toEqual(["a", "b"]);
  });

  it("on a shared canvas only skips the viewer's own operations", () => {
    expect(isOwnEcho({ op: "undo", authorUserId: "u1" }, "shared", "u1")).toBe(true);
    expect(isOwnEcho({ op: "undo", authorUserId: "u2" }, "shared", "u1")).toBe(false);
    expect(
      isOwnEcho({ op: "upsert_stroke", stroke: stroke("a", 0.1, "u1") }, "shared", "u1")
    ).toBe(true);
    expect(isOwnEcho({ op: "undo" }, "viewer", "u1")).toBe(false);
  });

  it("keeps unsent strokes on top of an older snapshot without repeating an undo", () => {
    const next = rebaseStrokes([stroke("a")], [{ op: "undo" }, upsert("b")]);
    expect(next.map((s) => s.id)).toEqual(["a", "b"]);
  });
});

describe("stroke sender", () => {
  it("sends one at a time, in order, and drops superseded frames of a stroke", async () => {
    const sent: CanvasOp[] = [];
    const release: Array<(outcome: SendOutcome) => void> = [];
    const sender = createStrokeSender(
      (op) => {
        sent.push(op);
        return new Promise<SendOutcome>((done) => release.push(done));
      },
      () => {}
    );
    sender.push(upsert("a", 0.1));
    sender.push(upsert("a", 0.2));
    sender.push(upsert("a", 0.3));
    sender.push({ op: "undo" });
    expect(sent).toHaveLength(1);
    for (let i = 0; i < 3; i += 1) {
      release[i]!("ok");
      await tick();
    }
    expect(sent).toEqual([upsert("a", 0.1), upsert("a", 0.3), { op: "undo" }]);
    expect(sender.pending()).toEqual([]);
  });

  it("retries a lost request and reports it when it keeps failing", async () => {
    let attempts = 0;
    let failures = 0;
    const sender = createStrokeSender(
      async () => {
        attempts += 1;
        return "retry";
      },
      () => {
        failures += 1;
      },
      async () => {}
    );
    sender.push(upsert("a"));
    await tick();
    expect(attempts).toBe(3);
    expect(failures).toBe(1);
  });
});
