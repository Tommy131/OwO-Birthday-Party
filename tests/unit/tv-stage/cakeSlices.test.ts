import { describe, expect, it } from "vitest";
import {
  MAX_PIECES,
  MIN_PIECES,
  countPresent,
  piecesFor,
  sliceCake,
  wholeCake,
  type CakeShape,
} from "../../../src/modules/countdown/cakeSlices";
import { cakeTimeline } from "../../../src/modules/countdown/CakeCeremony";

const SHAPE: CakeShape = { cx: 200, cy: 100, rx: 150, ry: 50, height: 60 };

describe("cake slicing", () => {
  it("cuts one piece for everyone present, within what a cake can show", () => {
    expect(piecesFor(7)).toBe(7);
    expect(piecesFor(0)).toBe(MIN_PIECES);
    expect(piecesFor(1)).toBe(MIN_PIECES);
    expect(piecesFor(500)).toBe(MAX_PIECES);
    expect(piecesFor(Number.NaN)).toBe(MIN_PIECES);
  });

  it("counts only members who are connected", () => {
    expect(countPresent(["a", "b", "c"], ["a", "c", "screen"])).toBe(2);
    expect(countPresent([], ["a"])).toBe(0);
  });

  it("makes as many slices and cuts as pieces, each slice once", () => {
    for (const pieces of [2, 3, 8, 13, 24]) {
      const { slices, cuts } = sliceCake(pieces, SHAPE);
      expect(slices).toHaveLength(pieces);
      expect(cuts).toHaveLength(pieces);
      expect(new Set(slices.map((s) => s.index)).size).toBe(pieces);
    }
  });

  it("puts every cut on the rim of the top", () => {
    for (const end of sliceCake(9, SHAPE).cuts) {
      const nx = (end.x - SHAPE.cx) / SHAPE.rx;
      const ny = (end.y - SHAPE.cy) / SHAPE.ry;
      expect(nx * nx + ny * ny).toBeCloseTo(1, 2);
    }
  });

  it("starts cutting straight to the back", () => {
    const first = sliceCake(6, SHAPE).cuts[0]!;
    expect(first.x).toBeCloseTo(SHAPE.cx, 1);
    expect(first.y).toBeCloseTo(SHAPE.cy - SHAPE.ry, 1);
  });

  it("paints back slices first and gives a wall only to slices facing the viewer", () => {
    const { slices } = sliceCake(4, SHAPE);
    // Moving apart, a back slice goes up the screen and a front one down.
    const ys = slices.map((s) => s.apart.y);
    expect([...ys].sort((a, b) => a - b)).toEqual(ys);
    for (const slice of slices) {
      if (slice.apart.y < 0) expect(slice.side).toBeNull();
      if (slice.apart.y > 0) expect(slice.side).not.toBeNull();
    }
  });

  it("moves the pieces apart evenly, so the cake stays centred", () => {
    const { slices } = sliceCake(10, SHAPE);
    const sum = slices.reduce((acc, s) => ({ x: acc.x + s.apart.x, y: acc.y + s.apart.y }), {
      x: 0,
      y: 0,
    });
    expect(Math.abs(sum.x)).toBeLessThan(0.5);
    expect(Math.abs(sum.y)).toBeLessThan(0.5);
  });
});

describe("cake show timeline", () => {
  it("keeps each cut readable and the whole show short, however many guests there are", () => {
    for (const pieces of [2, 8, 24]) {
      const { cutMs, cutAt, apartAt, doneAt } = cakeTimeline(pieces);
      expect(cutMs).toBeGreaterThanOrEqual(260);
      expect(cutMs).toBeLessThanOrEqual(600);
      expect(apartAt).toBeGreaterThanOrEqual(cutAt + pieces * cutMs);
      expect(doneAt).toBeGreaterThan(apartAt);
      expect(doneAt).toBeLessThan(15_000);
    }
  });
});

describe("the uncut cake", () => {
  it("is one closed top and one front wall", () => {
    const whole = wholeCake(SHAPE);
    expect(whole.top.match(/A /g)).toHaveLength(2);
    expect(whole.side.sponge.endsWith("Z")).toBe(true);
  });
});
