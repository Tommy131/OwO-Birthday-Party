/**
 * Shared drawing primitives, stroke validation, canvas operations, and SVG rendering.
 * Zero IO; shared identically by the authoritative server and browser client.
 */
import type { GameKind } from "./gameViews.js";
import type { LocalizedTextMap } from "./types.js";

export const DRAWING_VIRTUAL_WIDTH = 800;
export const DRAWING_VIRTUAL_HEIGHT = 600;
export const DRAWING_BACKGROUND = "#FFFDF9";

/** Erasing paints with the paper colour, so it leaves no trace. */
export const ERASER_COLOR = DRAWING_BACKGROUND;

export const DRAWING_PALETTE = [
  "#1F2937", // charcoal ink
  "#C2185B", // warm berry
  "#E11D48", // rose red
  "#D97706", // champagne amber
  "#15803D", // forest green
  "#0284C7", // sky blue
  "#7C3AED", // violet
  "#92400E", // cocoa brown
  ERASER_COLOR,
] as const;

export const DRAWING_MAX_STROKES = 200;
export const CO_DRAW_MAX_STROKES = 600;
export const DRAWING_MAX_POINTS_PER_STROKE = 500;
export const DRAWING_MIN_WIDTH = 0.002;
export const DRAWING_MAX_WIDTH = 0.06;

const SAFE_HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const SAFE_STROKE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const SAFE_AUTHOR_ID_RE = /^[A-Za-z0-9_-]{1,100}$/;

export interface DrawingPoint {
  x: number;
  y: number;
}

export interface DrawingStroke {
  id: string;
  color: string;
  width: number;
  points: DrawingPoint[];
  authorUserId?: string | undefined;
}

export type CanvasOp =
  | { op: "upsert_stroke"; stroke: DrawingStroke }
  | { op: "undo"; authorUserId?: string | undefined }
  | { op: "clear"; authorUserId?: string | undefined };

export interface ArtworkItem {
  id: string;
  roomId: string;
  roomCode: string;
  gameId: string;
  gameKind: GameKind;
  roundNumber: number;
  stepIndex: number;
  artistUserId: string;
  artistName: string;
  prompt: LocalizedTextMap | null;
  guessText: string | null;
  guessedByName: string | null;
  solved: boolean;
  strokes: DrawingStroke[];
  width: number;
  height: number;
  imageUrl: string;
  createdAt: string;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, Math.round(value * 10000) / 10000));
}

export function sanitizeHexColor(color: string): string {
  return SAFE_HEX_COLOR_RE.test(color) ? color.toUpperCase() : DRAWING_PALETTE[0];
}

export function clampStrokeWidth(width: number): number {
  if (!Number.isFinite(width)) return 0.008;
  return Math.max(DRAWING_MIN_WIDTH, Math.min(DRAWING_MAX_WIDTH, Math.round(width * 10000) / 10000));
}

export function sanitizeStroke(raw: DrawingStroke): DrawingStroke | null {
  if (!SAFE_STROKE_ID_RE.test(raw.id) || raw.points.length === 0) {
    return null;
  }
  const points = raw.points
    .slice(0, DRAWING_MAX_POINTS_PER_STROKE)
    .map((pt) => ({ x: clamp01(pt.x), y: clamp01(pt.y) }));
  const authorUserId =
    raw.authorUserId && SAFE_AUTHOR_ID_RE.test(raw.authorUserId) ? raw.authorUserId : undefined;
  return {
    id: raw.id,
    color: sanitizeHexColor(raw.color),
    width: clampStrokeWidth(raw.width),
    points,
    ...(authorUserId ? { authorUserId } : {}),
  };
}

export function applyCanvasOp(
  strokes: readonly DrawingStroke[],
  op: CanvasOp,
  maxStrokes = DRAWING_MAX_STROKES
): DrawingStroke[] {
  switch (op.op) {
    case "clear":
      return op.authorUserId
        ? strokes.filter((s) => s.authorUserId !== op.authorUserId)
        : [];
    case "undo": {
      if (strokes.length === 0) return [];
      if (!op.authorUserId) return strokes.slice(0, -1);
      for (let i = strokes.length - 1; i >= 0; i -= 1) {
        if (strokes[i]?.authorUserId === op.authorUserId) {
          return [...strokes.slice(0, i), ...strokes.slice(i + 1)];
        }
      }
      return [...strokes];
    }
    case "upsert_stroke": {
      const clean = sanitizeStroke(op.stroke);
      if (!clean) return [...strokes];
      const existingIndex = strokes.findIndex((s) => s.id === clean.id);
      if (existingIndex >= 0) {
        const next = [...strokes];
        next[existingIndex] = clean;
        return next;
      }
      if (strokes.length >= maxStrokes) {
        return [...strokes];
      }
      return [...strokes, clean];
    }
  }
}

/** Pure deterministic SVG export; validates every coordinate and color against safe bounds. */
export function renderStrokesToSvg(
  strokes: readonly DrawingStroke[],
  width = DRAWING_VIRTUAL_WIDTH,
  height = DRAWING_VIRTUAL_HEIGHT,
  background = DRAWING_BACKGROUND
): string {
  const safeW = Math.max(160, Math.min(2400, Math.round(width)));
  const safeH = Math.max(120, Math.min(1800, Math.round(height)));
  const safeBg = sanitizeHexColor(background);
  const elements: string[] = [
    `<rect width="${safeW}" height="${safeH}" fill="${safeBg}" rx="12" />`,
  ];

  for (const stroke of strokes) {
    if (stroke.points.length === 0) continue;
    const color = sanitizeHexColor(stroke.color);
    const strokePx = Math.max(1, Math.round(clampStrokeWidth(stroke.width) * safeW * 100) / 100);
    if (stroke.points.length === 1) {
      const pt = stroke.points[0]!;
      const cx = (clamp01(pt.x) * safeW).toFixed(2);
      const cy = (clamp01(pt.y) * safeH).toFixed(2);
      const r = (strokePx / 2).toFixed(2);
      elements.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" />`);
    } else {
      const pts = stroke.points
        .slice(0, DRAWING_MAX_POINTS_PER_STROKE)
        .map((pt) => `${(clamp01(pt.x) * safeW).toFixed(2)},${(clamp01(pt.y) * safeH).toFixed(2)}`)
        .join(" ");
      elements.push(
        `<polyline fill="none" stroke="${color}" stroke-width="${strokePx}" stroke-linecap="round" stroke-linejoin="round" points="${pts}" />`
      );
    }
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${safeW} ${safeH}" width="${safeW}" height="${safeH}">`,
    ...elements,
    "</svg>",
  ].join("");
}
