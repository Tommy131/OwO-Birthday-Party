/**
 * The cake of the cake-cutting show, as drawing instructions: a round cake seen from slightly
 * above, cut into equal wedges from the middle. Pure geometry, so it can be tested without a DOM.
 */

export interface CakeShape {
  /** Middle of the top surface. */
  cx: number;
  cy: number;
  /** Radii of the top ellipse: a circle seen at an angle. */
  rx: number;
  ry: number;
  /** How far the side wall reaches down. */
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/** The outer wall of one slice in three layers, each a closed path. */
export interface CakeWall {
  sponge: string;
  jam: string;
  frosting: string;
}

export interface CakeSlice {
  index: number;
  /** The wedge of frosting on top. */
  top: string;
  /** The part of the outer wall facing the viewer; `null` for a slice at the back. */
  side: CakeWall | null;
  /** The two cut faces, seen once the slices move apart. */
  faces: string[];
  /** Where a strawberry sits on the slice. */
  berry: Point;
  /** How far the slice moves when the pieces are pulled apart. */
  apart: Point;
}

export interface CakeDrawing {
  /** Back slices first, so the front ones are painted over them. */
  slices: CakeSlice[];
  /** One line per cut, from the middle to the rim, in the order they are made. */
  cuts: Point[];
}

/** Below two pieces there is nothing to cut; past this the wedges get too thin to see. */
export const MIN_PIECES = 2;
export const MAX_PIECES = 24;

/** The first cut runs straight to the back, so the knife starts where everyone can see it. */
const START = -Math.PI / 2;

/** The number of pieces for a room: everyone who is there, within what a cake can show. */
export function piecesFor(present: number): number {
  if (!Number.isFinite(present)) return MIN_PIECES;
  return Math.min(MAX_PIECES, Math.max(MIN_PIECES, Math.floor(present)));
}

/** How many members of a room are connected right now. */
export function countPresent(memberIds: readonly string[], onlineIds: readonly string[]): number {
  const online = new Set(onlineIds);
  return memberIds.filter((id) => online.has(id)).length;
}

const round = (n: number) => Math.round(n * 100) / 100;

function rim(shape: CakeShape, angle: number, drop = 0): Point {
  return {
    x: round(shape.cx + shape.rx * Math.cos(angle)),
    y: round(shape.cy + shape.ry * Math.sin(angle) + drop),
  };
}

const at = (p: Point) => `${p.x} ${p.y}`;

/** The front of the wall lies between 0 and π: there the rim is nearer than the middle. */
function frontPart(from: number, to: number): [number, number] | null {
  const lo = Math.max(from, 0);
  const hi = Math.min(to, Math.PI);
  return hi > lo ? [lo, hi] : null;
}

/** The uncut cake: one top and one front wall, with no seams between slices. */
export function wholeCake(shape: CakeShape): { top: string; side: CakeWall } {
  const left = rim(shape, Math.PI);
  const right = rim(shape, 0);
  const band = (fromDrop: number, toDrop: number) =>
    `M ${at(rim(shape, 0, fromDrop))} A ${shape.rx} ${shape.ry} 0 0 1 ${at(rim(shape, Math.PI, fromDrop))} ` +
    `L ${at(rim(shape, Math.PI, toDrop))} A ${shape.rx} ${shape.ry} 0 0 0 ${at(rim(shape, 0, toDrop))} Z`;
  return {
    top:
      `M ${at(right)} A ${shape.rx} ${shape.ry} 0 1 1 ${at(left)} ` +
      `A ${shape.rx} ${shape.ry} 0 1 1 ${at(right)} Z`,
    side: {
      sponge: band(0, shape.height),
      jam: band(shape.height * 0.46, shape.height * 0.58),
      frosting: band(0, shape.height * 0.16),
    },
  };
}

export function sliceCake(pieces: number, shape: CakeShape, spread = 0.16): CakeDrawing {
  const count = piecesFor(pieces);
  const step = (2 * Math.PI) / count;
  const centre = { x: shape.cx, y: shape.cy };
  const large = step > Math.PI ? 1 : 0;

  const slices: { slice: CakeSlice; depth: number }[] = [];
  for (let index = 0; index < count; index += 1) {
    const from = START + index * step;
    const to = from + step;
    const mid = from + step / 2;
    const a = rim(shape, from);
    const b = rim(shape, to);

    const front = frontPart(from, to);
    let side: CakeWall | null = null;
    if (front) {
      const [lo, hi] = front;
      const band = (fromDrop: number, toDrop: number) =>
        `M ${at(rim(shape, lo, fromDrop))} A ${shape.rx} ${shape.ry} 0 0 1 ${at(rim(shape, hi, fromDrop))} ` +
        `L ${at(rim(shape, hi, toDrop))} A ${shape.rx} ${shape.ry} 0 0 0 ${at(rim(shape, lo, toDrop))} Z`;
      side = {
        sponge: band(0, shape.height),
        jam: band(shape.height * 0.46, shape.height * 0.58),
        frosting: band(0, shape.height * 0.16),
      };
    }

    const down = shape.height;
    const face = (edge: Point) =>
      `M ${at(centre)} L ${at(edge)} L ${edge.x} ${round(edge.y + down)} L ${centre.x} ${round(centre.y + down)} Z`;

    slices.push({
      depth: Math.sin(mid),
      slice: {
        index,
        top: `M ${at(centre)} L ${at(a)} A ${shape.rx} ${shape.ry} 0 ${large} 1 ${at(b)} Z`,
        side,
        faces: [face(a), face(b)],
        berry: {
          x: round(shape.cx + shape.rx * 0.7 * Math.cos(mid)),
          y: round(shape.cy + shape.ry * 0.7 * Math.sin(mid)),
        },
        apart: {
          x: round(Math.cos(mid) * shape.rx * spread),
          y: round(Math.sin(mid) * shape.ry * spread),
        },
      },
    });
  }

  return {
    slices: slices
      .sort((p, q) => p.depth - q.depth || p.slice.index - q.slice.index)
      .map(({ slice }) => slice),
    cuts: Array.from({ length: count }, (_, index) => rim(shape, START + index * step)),
  };
}
