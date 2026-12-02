import { describe, expect, it } from "vitest";
import {
  advanceCoDraw,
  applyCoDrawCanvasOp,
  coDrawContributors,
  createCoDraw,
  type CoDrawThemeItem,
} from "../../../server/features/party-games/domain/coDraw.js";
import { projectCoDraw } from "../../../server/features/party-games/domain/views.js";
import type { EngineEnv } from "../../../server/features/party-games/domain/common.js";
import type { GameSeat } from "../../../src/domain/gameViews.js";

const SEATS: GameSeat[] = [
  { userId: "u1", name: "Alice", seat: 1 },
  { userId: "u2", name: "Bob", seat: 2 },
];

const THEMES: CoDrawThemeItem[] = [
  {
    id: "cake",
    title: {
      en: "Giant Cake",
      "zh-CN": "巨型蛋糕",
      de: "Riesentorte",
      id: "Kue Raksasa",
    },
    detail: {
      en: "Add candles!",
      "zh-CN": "画上蜡烛！",
      de: "Kerzen malen!",
      id: "Tambahkan lilin!",
    },
  },
];

const env = (now = 1_000_000): EngineEnv => ({ rng: () => 0.1, now });

describe("Co-Draw domain engine", () => {
  it("supports concurrent multi-author drawing and per-author Undo/Clear without erasing teammates", () => {
    let state = createCoDraw(SEATS, THEMES, env(), 90);
    expect(state.phase).toBe("creating");

    // Alice draws 2 strokes; Bob draws 1 stroke.
    const r1 = applyCoDrawCanvasOp(state, "u1", {
      op: "upsert_stroke",
      stroke: { id: "a1", color: "#C2185B", width: 0.01, points: [{ x: 0.1, y: 0.1 }] },
    });
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    state = r1.state;

    const r2 = applyCoDrawCanvasOp(state, "u2", {
      op: "upsert_stroke",
      stroke: { id: "b1", color: "#0284C7", width: 0.01, points: [{ x: 0.5, y: 0.5 }] },
    });
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    state = r2.state;

    const r3 = applyCoDrawCanvasOp(state, "u1", {
      op: "upsert_stroke",
      stroke: { id: "a2", color: "#15803D", width: 0.01, points: [{ x: 0.8, y: 0.8 }] },
    });
    expect(r3.ok).toBe(true);
    if (!r3.ok) return;
    state = r3.state;

    expect(state.strokes).toHaveLength(3);
    expect(coDrawContributors(state)).toEqual(["u1", "u2"]);

    // Alice clicks Undo -> only Alice's latest stroke (a2) is removed; Bob's b1 remains!
    const undoAlice = applyCoDrawCanvasOp(state, "u1", { op: "undo" });
    expect(undoAlice.ok).toBe(true);
    if (!undoAlice.ok) return;
    state = undoAlice.state;
    expect(state.strokes.map((s) => s.id)).toEqual(["a1", "b1"]);

    // Bob clicks Clear -> only Bob's b1 is removed; Alice's a1 remains!
    const clearBob = applyCoDrawCanvasOp(state, "u2", { op: "clear" });
    expect(clearBob.ok).toBe(true);
    if (!clearBob.ok) return;
    state = clearBob.state;
    expect(state.strokes.map((s) => s.id)).toEqual(["a1"]);
    expect(coDrawContributors(state)).toEqual(["u1"]);

    // Non-player cannot draw.
    const outsider = applyCoDrawCanvasOp(state, "outsider", { op: "clear" });
    expect(outsider.ok).toBe(false);

    // Advance finishes the mural and locks drawing.
    state = advanceCoDraw(state);
    expect(state.phase).toBe("game_over");
    const view = projectCoDraw(state, { userId: "u1", godView: false });
    expect(view.canDraw).toBe(false);
    expect(view.contributorIds).toEqual(["u1"]);
  });
});
