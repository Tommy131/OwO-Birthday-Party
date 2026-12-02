import { useCallback, useEffect, useRef, useState } from "react";
import {
  DRAWING_BACKGROUND,
  DRAWING_MAX_POINTS_PER_STROKE,
  DRAWING_PALETTE,
  DRAWING_VIRTUAL_HEIGHT,
  DRAWING_VIRTUAL_WIDTH,
  ERASER_COLOR,
  type CanvasOp,
  type DrawingPoint,
  type DrawingStroke,
} from "@domain/drawing";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { ConfirmModal } from "@core/ui/ConfirmModal";
import { PartyIcon } from "@core/ui/icons";

const STREAM_INTERVAL_MS = 120;
const BRUSH_WIDTHS = [
  { id: "thin", value: 0.005, sizePx: 6 },
  { id: "medium", value: 0.011, sizePx: 12 },
  { id: "thick", value: 0.022, sizePx: 18 },
] as const;

interface DrawingCanvasProps {
  locale: SupportedLocale;
  strokes: readonly DrawingStroke[];
  editable: boolean;
  onOp?: ((op: CanvasOp) => void) | undefined;
  ariaLabel: string;
  compact?: boolean | undefined;
  toolbarLayout?: "default" | "compact" | undefined;
  fitContainer?: boolean | undefined;
}

export function drawStrokesOnContext(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  strokes: readonly DrawingStroke[]
): void {
  ctx.fillStyle = DRAWING_BACKGROUND;
  ctx.fillRect(0, 0, width, height);

  for (const stroke of strokes) {
    if (stroke.points.length === 0) continue;
    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;
    const pxWidth = Math.max(1.5, stroke.width * width);
    ctx.lineWidth = pxWidth;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (stroke.points.length === 1) {
      const pt = stroke.points[0]!;
      ctx.beginPath();
      ctx.arc(pt.x * width, pt.y * height, pxWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }

    ctx.beginPath();
    const first = stroke.points[0]!;
    ctx.moveTo(first.x * width, first.y * height);
    for (let i = 1; i < stroke.points.length; i += 1) {
      const pt = stroke.points[i]!;
      ctx.lineTo(pt.x * width, pt.y * height);
    }
    ctx.stroke();
  }
}

export async function renderStrokesToPngBlob(
  strokes: readonly DrawingStroke[],
  width = 1200,
  height = 900
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context unavailable");
  }
  drawStrokesOnContext(ctx, width, height, strokes);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Failed to export PNG"));
    }, "image/png");
  });
}

export async function renderStrokesToPngDataUrl(
  strokes: readonly DrawingStroke[],
  width = DRAWING_VIRTUAL_WIDTH,
  height = DRAWING_VIRTUAL_HEIGHT
): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context unavailable");
  }
  drawStrokesOnContext(ctx, width, height, strokes);
  return canvas.toDataURL("image/png");
}

function makeStrokeId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `s_${Date.now().toString(36)}_${rand}`;
}

export function DrawingCanvas({
  locale,
  strokes,
  editable,
  onOp,
  ariaLabel,
  compact = false,
  toolbarLayout = "default",
  fitContainer = false,
}: DrawingCanvasProps) {
  const t = (key: string) => defaultLocalizer.t(locale, key);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [color, setColor] = useState<string>(DRAWING_PALETTE[0]);
  const [brushIndex, setBrushIndex] = useState<number>(1);
  const brushWidth = BRUSH_WIDTHS[brushIndex]?.value ?? BRUSH_WIDTHS[1].value;
  const draftRef = useRef<DrawingStroke | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const lastFlushRef = useRef<number>(0);
  const [renderTick, setRenderTick] = useState(0);
  const [confirmClear, setConfirmClear] = useState(false);

  const paint = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cssWidth: number;
    let cssHeight: number;
    if (fitContainer && stageRef.current) {
      const stageRect = stageRef.current.getBoundingClientRect();
      const maxW = Math.max(160, stageRect.width);
      const maxH = Math.max(120, stageRect.height);
      const fitW = Math.floor(Math.min(maxW, (maxH * 4) / 3));
      const fitH = Math.floor((fitW * 3) / 4);
      cssWidth = Math.max(160, fitW);
      cssHeight = Math.max(120, fitH);
      canvas.style.width = `${cssWidth}px`;
      canvas.style.height = `${cssHeight}px`;
    } else {
      const rect = canvas.getBoundingClientRect();
      cssWidth = Math.max(160, Math.round(rect.width || DRAWING_VIRTUAL_WIDTH));
      cssHeight = Math.max(120, Math.round((cssWidth * 3) / 4));
      canvas.style.width = "";
      canvas.style.height = "";
    }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.round(cssWidth * dpr);
    const targetH = Math.round(cssHeight * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const draft = draftRef.current;
    const all = draft ? [...strokes.filter((s) => s.id !== draft.id), draft] : strokes;
    drawStrokesOnContext(ctx, canvas.width, canvas.height, all);
  }, [strokes, fitContainer]);

  useEffect(() => {
    paint();
  }, [paint, renderTick]);

  useEffect(() => {
    const target = fitContainer ? stageRef.current : canvasRef.current;
    if (!target || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => paint());
    observer.observe(target);
    return () => observer.disconnect();
  }, [paint, fitContainer]);

  const toNormalizedPoint = (evt: React.PointerEvent<HTMLCanvasElement>): DrawingPoint => {
    const rect = evt.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (evt.clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, (evt.clientY - rect.top) / Math.max(1, rect.height)));
    return {
      x: Math.round(x * 10000) / 10000,
      y: Math.round(y * 10000) / 10000,
    };
  };

  const flushDraft = (force: boolean) => {
    const draft = draftRef.current;
    if (!draft || !onOp) return;
    const now = Date.now();
    if (!force && now - lastFlushRef.current < STREAM_INTERVAL_MS) return;
    lastFlushRef.current = now;
    onOp({
      op: "upsert_stroke",
      stroke: {
        ...draft,
        points: [...draft.points],
      },
    });
  };

  const handlePointerDown = (evt: React.PointerEvent<HTMLCanvasElement>) => {
    if (!editable || !onOp || pointerIdRef.current !== null) return;
    evt.preventDefault();
    evt.currentTarget.setPointerCapture(evt.pointerId);
    pointerIdRef.current = evt.pointerId;
    const pt = toNormalizedPoint(evt);
    draftRef.current = {
      id: makeStrokeId(),
      color,
      width: brushWidth,
      points: [pt],
    };
    lastFlushRef.current = 0;
    setRenderTick((n) => n + 1);
  };

  const handlePointerMove = (evt: React.PointerEvent<HTMLCanvasElement>) => {
    if (!editable || pointerIdRef.current !== evt.pointerId || !draftRef.current) return;
    evt.preventDefault();
    const pt = toNormalizedPoint(evt);
    const pts = draftRef.current.points;
    const prev = pts[pts.length - 1];
    if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 0.002) {
      return;
    }
    if (pts.length < DRAWING_MAX_POINTS_PER_STROKE) {
      pts.push(pt);
    }
    setRenderTick((n) => n + 1);
    flushDraft(false);
  };

  const finishStroke = (evt: React.PointerEvent<HTMLCanvasElement>) => {
    if (pointerIdRef.current !== evt.pointerId) return;
    if (evt.currentTarget.hasPointerCapture(evt.pointerId)) {
      evt.currentTarget.releasePointerCapture(evt.pointerId);
    }
    pointerIdRef.current = null;
    flushDraft(true);
    draftRef.current = null;
    setRenderTick((n) => n + 1);
  };

  /** A colour is named, never read out as a hex code; the chosen one says so as well. */
  const swatchLabel = (swatch: string, selected: boolean): string => {
    const name =
      swatch === ERASER_COLOR
        ? t("games.drawGuess.eraser")
        : t(`games.drawGuess.color.${swatch.slice(1).toUpperCase()}`);
    return selected ? `${name}, ${t("games.drawGuess.colorSelected")}` : name;
  };

  return (
    <div
      className={`drawing-canvas-wrap ${compact ? "drawing-canvas-wrap--compact" : ""} ${
        fitContainer ? "drawing-canvas-wrap--fit" : ""
      }`}
    >
      <div ref={stageRef} className={fitContainer ? "drawing-canvas-stage" : undefined}>
        <canvas
          ref={canvasRef}
          className={`drawing-canvas ${editable ? "drawing-canvas--editable" : ""}`}
          aria-label={ariaLabel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
        />
      </div>
      {editable && toolbarLayout === "compact" ? (
        <div
          className="drawing-toolbar drawing-toolbar--compact"
          role="toolbar"
          aria-label={t("games.drawGuess.toolbarLabel")}
        >
          {DRAWING_PALETTE.map((swatch) => {
            const isEraser = swatch === ERASER_COLOR;
            const selected = color === swatch;
            return (
              <button
                key={swatch}
                type="button"
                className={`drawing-swatch drawing-swatch--compact ${
                  selected ? "drawing-swatch--active" : ""
                } ${isEraser ? "drawing-swatch--eraser" : ""}`}
                style={{ backgroundColor: swatch }}
                aria-label={swatchLabel(swatch, selected)}
                aria-pressed={selected}
                onClick={() => setColor(swatch)}
              >
                {isEraser ? <PartyIcon name="eraser" size={16} /> : selected ? <PartyIcon name="check" size={16} /> : null}
              </button>
            );
          })}
          {BRUSH_WIDTHS.map((brush, idx) => (
            <button
              key={brush.id}
              type="button"
              className={`drawing-tool-btn drawing-tool-btn--compact ${
                brushIndex === idx ? "drawing-tool-btn--active" : ""
              }`}
              aria-label={t(`games.drawGuess.brush.${brush.id}`)}
              aria-pressed={brushIndex === idx}
              onClick={() => setBrushIndex(idx)}
            >
              <span
                className="drawing-brush-dot"
                style={{ width: brush.sizePx, height: brush.sizePx }}
                aria-hidden="true"
              />
            </button>
          ))}
          <button
            type="button"
            className="drawing-tool-btn drawing-tool-btn--compact"
            aria-label={t("games.drawGuess.undo")}
            disabled={strokes.length === 0}
            onClick={() => onOp?.({ op: "undo" })}
          >
            <PartyIcon name="undo" />
          </button>
          <button
            type="button"
            className="drawing-tool-btn drawing-tool-btn--compact drawing-tool-btn--danger"
            aria-label={t("games.drawGuess.clear")}
            disabled={strokes.length === 0}
            onClick={() => setConfirmClear(true)}
          >
            <PartyIcon name="trash" />
          </button>
        </div>
      ) : editable ? (
        <div className="drawing-toolbar" role="toolbar" aria-label={t("games.drawGuess.toolbarLabel")}>
          <div className="drawing-toolbar__group" role="group" aria-label={t("games.drawGuess.colorsLabel")}>
            {DRAWING_PALETTE.map((swatch) => {
              const isEraser = swatch === ERASER_COLOR;
              const selected = color === swatch;
              return (
                <button
                  key={swatch}
                  type="button"
                  className={`drawing-swatch ${selected ? "drawing-swatch--active" : ""} ${isEraser ? "drawing-swatch--eraser" : ""}`}
                  style={{ backgroundColor: swatch }}
                  aria-label={swatchLabel(swatch, selected)}
                  aria-pressed={selected}
                  onClick={() => setColor(swatch)}
                >
                  {isEraser ? <PartyIcon name="eraser" size={16} /> : selected ? <PartyIcon name="check" size={16} /> : null}
                </button>
              );
            })}
          </div>
          <div className="drawing-toolbar__group" role="group" aria-label={t("games.drawGuess.brushLabel")}>
            {BRUSH_WIDTHS.map((brush, idx) => (
              <button
                key={brush.id}
                type="button"
                className={`drawing-tool-btn ${brushIndex === idx ? "drawing-tool-btn--active" : ""}`}
                aria-label={t(`games.drawGuess.brush.${brush.id}`)}
                aria-pressed={brushIndex === idx}
                onClick={() => setBrushIndex(idx)}
              >
                <span
                  className="drawing-brush-dot"
                  style={{ width: brush.sizePx, height: brush.sizePx }}
                  aria-hidden="true"
                />
              </button>
            ))}
          </div>
          <div className="drawing-toolbar__group">
            <button
              type="button"
              className="party-btn"
              disabled={strokes.length === 0}
              onClick={() => onOp?.({ op: "undo" })}
            >
              {t("games.drawGuess.undo")}
            </button>
            <button
              type="button"
              className="party-btn party-btn--danger"
              disabled={strokes.length === 0}
              onClick={() => setConfirmClear(true)}
            >
              {t("games.drawGuess.clear")}
            </button>
          </div>
        </div>
      ) : null}
      <ConfirmModal
        open={confirmClear}
        title={t("games.drawGuess.clearConfirmTitle")}
        description={t("games.drawGuess.clearConfirmDesc")}
        confirmLabel={t("games.drawGuess.clear")}
        cancelLabel={t("common.cancel")}
        tone="danger"
        onConfirm={() => {
          setConfirmClear(false);
          onOp?.({ op: "clear" });
        }}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
}
