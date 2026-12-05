/**
 * The cake-cutting show: the party behind goes soft, a cake spins in from nowhere, the candles go
 * out and a little chef cuts it into one piece for everyone in the room. Phones can watch it again
 * or close it; a shared screen has nobody to click, so it plays on a loop while it is shown.
 */
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { PartyIcon } from "@core/ui/icons";
import { piecesFor, sliceCake, wholeCake, type CakeShape } from "./cakeSlices";
import "./cakeCeremony.css";

type Phase = "arrive" | "cut" | "apart" | "done";

const SHAPE: CakeShape = { cx: 230, cy: 176, rx: 150, ry: 56, height: 76 };
const WHOLE = wholeCake(SHAPE);
const PLATE = { cx: 230, cy: 262, rx: 188, ry: 66 };
/** Three candles in the middle of the top, blown out before the first cut. */
const CANDLES = [-22, 0, 22];
const SPARKLES = [
  { x: 52, y: 70, s: 1 },
  { x: 404, y: 52, s: 0.8 },
  { x: 92, y: 300, s: 0.7 },
  { x: 330, y: 32, s: 0.6 },
  { x: 24, y: 196, s: 0.9 },
  { x: 140, y: 26, s: 0.7 },
];
const CONFETTI = 48;

/** When each part of the show starts, in milliseconds; the cutting stretches with the pieces. */
export function cakeTimeline(pieces: number) {
  const count = piecesFor(pieces);
  const cutMs = Math.round(Math.min(600, Math.max(260, 4800 / count)));
  const cutAt = 3100;
  // The candles go out first; the knife starts 450 ms into the cutting (see the CSS delays).
  const apartAt = cutAt + 450 + count * cutMs + 250;
  return { cutMs, cutAt, apartAt, doneAt: apartAt + 900 };
}

/** On a loop, the finished cake stays this long before the show starts again. */
const LOOP_HOLD_MS = 7000;

function subscribeFullscreenChange(onChange: () => void): () => void {
  document.addEventListener("fullscreenchange", onChange);
  return () => document.removeEventListener("fullscreenchange", onChange);
}

/** Only the fullscreen element's subtree is painted, so the show must live inside it. */
function getOverlayHost(): Element {
  return document.fullscreenElement ?? document.body;
}

function reducedMotion(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

interface CakeCeremonyProps {
  locale: SupportedLocale;
  /** How many people are in the room; the cake is cut into that many pieces. */
  present: number;
  /** A phone: offers to watch again and to close. Without it the show loops for a shared screen. */
  onClose?: (() => void) | undefined;
}

export function CakeCeremony({ locale, present, onClose }: CakeCeremonyProps) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const titleId = useId();
  const overlayHost = useSyncExternalStore(subscribeFullscreenChange, getOverlayHost);
  const [still] = useState(reducedMotion);
  const [run, setRun] = useState(0);
  const [phase, setPhase] = useState<Phase>(still ? "done" : "arrive");
  const replayRef = useRef<HTMLButtonElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  // The count is taken once per run, so somebody leaving does not re-cut the cake mid-show.
  const [pieces, setPieces] = useState(() => piecesFor(present));
  const presentRef = useRef(present);
  presentRef.current = present;

  const drawing = useMemo(() => sliceCake(pieces, SHAPE), [pieces]);
  const timeline = cakeTimeline(pieces);

  useEffect(() => {
    if (still) return;
    setPhase("arrive");
    const timers = [
      window.setTimeout(() => setPhase("cut"), timeline.cutAt),
      window.setTimeout(() => setPhase("apart"), timeline.apartAt),
      window.setTimeout(() => setPhase("done"), timeline.doneAt),
    ];
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [run, still, timeline.cutAt, timeline.apartAt, timeline.doneAt]);

  const replay = useCallback(() => {
    setPieces(piecesFor(presentRef.current));
    setRun((n) => n + 1);
  }, []);

  // A shared screen has nobody to press "again".
  useEffect(() => {
    if (onClose || phase !== "done" || still) return;
    const id = window.setTimeout(replay, LOOP_HOLD_MS);
    return () => window.clearTimeout(id);
  }, [onClose, phase, still, replay]);

  // On a phone it is a dialog: focus goes in, stays in, and returns where it was.
  useEffect(() => {
    if (!onClose) return;
    previousFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const raf = window.requestAnimationFrame(() => closeRef.current?.focus());
    const onKey = (evt: KeyboardEvent) => {
      if (evt.key === "Escape") {
        evt.preventDefault();
        onClose();
      } else if (evt.key === "Tab") {
        const first = replayRef.current;
        const last = closeRef.current;
        if (!first || !last) return;
        const active = document.activeElement;
        if (evt.shiftKey && active === first) {
          evt.preventDefault();
          last.focus();
        } else if (!evt.shiftKey && active === last) {
          evt.preventDefault();
          first.focus();
        } else if (active !== first && active !== last) {
          evt.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
      previousFocus.current?.focus();
    };
  }, [onClose]);

  const step = (2 * Math.PI * SHAPE.rx * 0.7) / pieces;
  const berry = Math.max(5, Math.min(13, step * 0.26));
  const caption = t("cake.cutInto", { count: pieces });
  const vars = {
    "--cut-ms": `${timeline.cutMs}ms`,
    "--cuts": pieces,
  } as CSSProperties;

  const show = (
    <div
      className={`cake-show cake-show--${phase} ${still ? "cake-show--still" : ""}`}
      role={onClose ? "dialog" : undefined}
      aria-modal={onClose ? true : undefined}
      aria-labelledby={titleId}
      data-testid="cake-show"
      data-pieces={pieces}
      style={vars}
    >
      <div className="cake-show__rays" aria-hidden="true" />
      {phase === "done" && !still ? (
        <div className="cake-show__confetti" aria-hidden="true">
          {Array.from({ length: CONFETTI }, (_, i) => (
            <span
              key={i}
              // A fixed pattern: every screen rains the same way.
              style={
                {
                  "--x": `${(i * 37) % 100}%`,
                  "--delay": `${((i * 53) % 30) / 10}s`,
                  "--fall": `${3 + ((i * 29) % 25) / 10}s`,
                } as CSSProperties
              }
            />
          ))}
        </div>
      ) : null}

      <div className="cake-show__panel">
        <h2 className="cake-show__title" id={titleId}>
          {t("tv.cakeTimeBanner")}
        </h2>

        <svg
          key={run}
          className="cake-show__scene"
          viewBox="0 0 560 360"
          role="img"
          aria-label={t("cake.sceneLabel", { count: pieces })}
        >
          <g className="cake-show__cake">
            <ellipse className="cake-show__plate-rim" cx={PLATE.cx} cy={PLATE.cy + 6} rx={PLATE.rx} ry={PLATE.ry} />
            <ellipse className="cake-show__plate" cx={PLATE.cx} cy={PLATE.cy} rx={PLATE.rx} ry={PLATE.ry} />
            {/* Under the slices until they part, so the uncut cake shows no seams. */}
            <g className="cake-show__whole">
              <path className="cake-show__sponge" d={WHOLE.side.sponge} />
              <path className="cake-show__jam" d={WHOLE.side.jam} />
              <path className="cake-show__frosting" d={WHOLE.side.frosting} />
              <path className="cake-show__top" d={WHOLE.top} />
            </g>

            {drawing.slices.map((slice) => (
              <g
                key={slice.index}
                className="cake-show__slice"
                style={{ "--dx": `${slice.apart.x}px`, "--dy": `${slice.apart.y}px` } as CSSProperties}
              >
                {slice.faces.map((face, i) => (
                  <path key={i} className="cake-show__face" d={face} />
                ))}
                {slice.side ? (
                  <>
                    <path className="cake-show__sponge" d={slice.side.sponge} />
                    <path className="cake-show__jam" d={slice.side.jam} />
                    <path className="cake-show__frosting" d={slice.side.frosting} />
                  </>
                ) : null}
                <path className="cake-show__top" d={slice.top} />
                <g className="cake-show__berry">
                  <circle cx={slice.berry.x} cy={slice.berry.y} r={berry} />
                  <path
                    className="cake-show__leaf"
                    d={`M ${slice.berry.x - berry * 0.6} ${slice.berry.y - berry * 0.8} Q ${slice.berry.x} ${slice.berry.y - berry * 1.5} ${slice.berry.x + berry * 0.6} ${slice.berry.y - berry * 0.8}`}
                  />
                </g>
              </g>
            ))}

            {phase === "cut" ? (
              <g className="cake-show__cuts">
                {drawing.cuts.map((end, i) => (
                  <line
                    key={i}
                    x1={SHAPE.cx}
                    y1={SHAPE.cy}
                    x2={end.x}
                    y2={end.y}
                    pathLength={1}
                    style={{ "--i": i } as CSSProperties}
                  />
                ))}
              </g>
            ) : null}

            <g className="cake-show__candles">
              {CANDLES.map((dx, i) => (
                <g key={dx} style={{ "--i": i } as CSSProperties}>
                  <rect className="cake-show__candle" x={SHAPE.cx + dx - 4} y={SHAPE.cy - 44 + (i % 2) * 6} width={8} height={44 - (i % 2) * 6} rx={3} />
                  <path
                    className="cake-show__flame"
                    d={`M ${SHAPE.cx + dx} ${SHAPE.cy - 62 + (i % 2) * 6} q 7 10 0 16 q -7 -6 0 -16 Z`}
                  />
                </g>
              ))}
            </g>
          </g>

          <g transform="translate(470 0)">
            <g className="cake-show__chef">
              <rect className="cake-show__trousers" x={-18} y={288} width={13} height={44} rx={5} />
              <rect className="cake-show__trousers" x={5} y={288} width={13} height={44} rx={5} />
              <ellipse className="cake-show__ink" cx={-12} cy={334} rx={11} ry={5} />
              <ellipse className="cake-show__ink" cx={12} cy={334} rx={11} ry={5} />
              <rect className="cake-show__jacket" x={-30} y={214} width={60} height={82} rx={18} />
              <path className="cake-show__apron" d="M -20 238 H 20 V 292 Q 0 300 -20 292 Z" />
              <line className="cake-show__arm" x1={24} y1={228} x2={36} y2={266} />
              <circle className="cake-show__skin" cx={36} cy={268} r={7} />
              <circle className="cake-show__skin" cx={0} cy={190} r={26} />
              <circle className="cake-show__ink" cx={-9} cy={186} r={3} />
              <circle className="cake-show__ink" cx={9} cy={186} r={3} />
              <circle className="cake-show__cheek" cx={-15} cy={196} r={4} />
              <circle className="cake-show__cheek" cx={15} cy={196} r={4} />
              <path className="cake-show__smile" d="M -8 198 Q 0 206 8 198" />
              <rect className="cake-show__hat" x={-20} y={156} width={40} height={14} rx={3} />
              <circle className="cake-show__hat" cx={-14} cy={148} r={14} />
              <circle className="cake-show__hat" cx={14} cy={148} r={14} />
              <circle className="cake-show__hat" cx={0} cy={138} r={17} />
              <g className="cake-show__knife-arm">
                <line className="cake-show__arm" x1={-22} y1={228} x2={-60} y2={208} />
                <rect className="cake-show__handle" x={-86} y={199} width={26} height={9} rx={4} />
                <path className="cake-show__blade" d="M -86 197 L -176 184 Q -182 192 -174 198 L -86 209 Z" />
                <circle className="cake-show__skin" cx={-62} cy={206} r={8} />
                <path className="cake-show__glint" d="M -150 184 l 4 -9 l 4 9 l 9 4 l -9 4 l -4 9 l -4 -9 l -9 -4 Z" />
              </g>
            </g>
          </g>

          <g className="cake-show__sparkles">
            {SPARKLES.map((p, i) => (
              <path
                key={i}
                d={`M ${p.x} ${p.y - 14 * p.s} L ${p.x + 4 * p.s} ${p.y - 4 * p.s} L ${p.x + 14 * p.s} ${p.y} L ${p.x + 4 * p.s} ${p.y + 4 * p.s} L ${p.x} ${p.y + 14 * p.s} L ${p.x - 4 * p.s} ${p.y + 4 * p.s} L ${p.x - 14 * p.s} ${p.y} L ${p.x - 4 * p.s} ${p.y - 4 * p.s} Z`}
                style={{ "--i": i } as CSSProperties}
              />
            ))}
          </g>
        </svg>

        <p className="cake-show__caption" role="status">
          {phase === "done" ? caption : ""}
        </p>

        {onClose ? (
          <div className="party-row cake-show__actions">
            <button ref={replayRef} type="button" className="party-btn" onClick={replay}>
              <PartyIcon name="replay" /> {t("cake.replay")}
            </button>
            <button
              ref={closeRef}
              type="button"
              className="party-btn party-btn--primary"
              onClick={onClose}
            >
              {t("cake.close")}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );

  return onClose ? createPortal(show, overlayHost) : show;
}
