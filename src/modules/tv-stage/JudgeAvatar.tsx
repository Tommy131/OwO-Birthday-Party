/**
 * The AI judge on the big screen: a glass mask whose mouth, halo and the line below it move with
 * the narration. Clips are heard through an analyser; the browser's own voice gives no sound,
 * so its voiceprint is timed to the words instead. Decoration only: the sentence is on screen.
 */
import { useEffect, useId, useRef, useSyncExternalStore } from "react";
import type { SupportedLocale } from "@domain/types";
import {
  getVoiceActivity,
  lastVoicePulse,
  subscribeVoiceActivity,
  voiceAnalyser,
} from "@core/audio/voicePlayer";
import { defaultLocalizer } from "@core/i18n/localizer";
import {
  bandsFromPulse,
  bandsFromSpectrum,
  idleBands,
  JUDGE_BANDS,
  loudness,
  mouthHeights,
  type JudgeMood,
} from "./judgeMotion";
import "./judge.css";

/** A television does not need more than this. */
const FRAME_MS = 1000 / 40;
const MOUTH_BARS = 11;
const EYE_OPEN: Record<JudgeMood, number> = { night: 0.5, day: 1, verdict: 0.8, victory: 0.62 };
const BROW_TILT: Record<JudgeMood, number> = { night: -2, day: -6, verdict: 12, victory: -12 };

interface Canvas2D {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  width: number;
  height: number;
}

function sized(canvas: HTMLCanvasElement | null): Canvas2D | null {
  const context = canvas?.getContext("2d");
  if (!canvas || !context) return null;
  return { canvas, context, width: 0, height: 0 };
}

function resize(target: Canvas2D): void {
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  target.width = target.canvas.clientWidth;
  target.height = target.canvas.clientHeight;
  target.canvas.width = Math.max(1, Math.round(target.width * ratio));
  target.canvas.height = Math.max(1, Math.round(target.height * ratio));
  target.context.setTransform(ratio, 0, 0, ratio, 0, 0);
}

export function JudgeAvatar({ locale, mood }: { locale: SupportedLocale; mood: JudgeMood }) {
  const t = (key: string) => defaultLocalizer.t(locale, key);
  const activity = useSyncExternalStore(subscribeVoiceActivity, getVoiceActivity);
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const url = (name: string) => `url(#${id}-${name})`;

  const rootRef = useRef<HTMLElement | null>(null);
  const ringRef = useRef<HTMLCanvasElement | null>(null);
  const waveRef = useRef<HTMLCanvasElement | null>(null);
  const bobRef = useRef<SVGGElement | null>(null);
  const haloRef = useRef<SVGGElement | null>(null);
  const eyeRefs = useRef<Array<SVGGElement | null>>([]);
  const pupilRefs = useRef<Array<SVGEllipseElement | null>>([]);
  const browRefs = useRef<Array<SVGPathElement | null>>([]);
  const mouthRefs = useRef<Array<SVGRectElement | null>>([]);
  const moodRef = useRef(mood);
  moodRef.current = mood;

  useEffect(() => {
    const root = rootRef.current;
    const ring = sized(ringRef.current);
    const wave = sized(waveRef.current);
    if (!root || !ring || !wave) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const bands = new Float32Array(JUDGE_BANDS);
    let spectrum = new Uint8Array(0);
    let colours = { mood: "", eye: "", a: "", b: "" };
    let energy = 0;
    let seenPulse = 0;
    let lastBeat = 0;
    let look = { x: 0, y: 0 };
    let lookTo = { x: 0, y: 0 };
    let nextLook = 0;
    let nextBlink = 1500;
    let blinkAt = -1;
    let frame = 0;
    let last = 0;

    const sizeAll = () => {
      resize(ring);
      resize(wave);
    };
    const observer = new ResizeObserver(sizeAll);
    observer.observe(ring.canvas);
    observer.observe(wave.canvas);
    sizeAll();

    const listen = (now: number, speaking: boolean) => {
      const analyser = voiceAnalyser();
      if (speaking && analyser) {
        if (spectrum.length !== analyser.frequencyBinCount) {
          spectrum = new Uint8Array(analyser.frequencyBinCount);
        }
        analyser.getByteFrequencyData(spectrum);
        bandsFromSpectrum(spectrum, bands, analyser.context.sampleRate / analyser.fftSize);
        return;
      }
      if (!speaking) {
        energy = 0;
        idleBands(bands, now / 1000);
        return;
      }
      // Words the browser reports, and a steady syllable beat where it reports none.
      const pulse = lastVoicePulse();
      if (pulse !== seenPulse) {
        seenPulse = pulse;
        energy = 1;
      } else if (now - pulse > 400 && now - lastBeat > 210) {
        lastBeat = now;
        energy = Math.max(energy, 0.55 + 0.45 * Math.random());
      }
      energy *= 0.86;
      bandsFromPulse(energy, bands);
    };

    const drawFace = (now: number, level: number, speaking: boolean, current: JudgeMood) => {
      const bob = still ? 0 : Math.sin(now / 900) * 5;
      bobRef.current?.setAttribute("transform", `translate(0 ${bob.toFixed(2)})`);
      if (!still && now > nextLook) {
        lookTo = { x: (Math.random() - 0.5) * 14, y: (Math.random() - 0.5) * 5 };
        nextLook = now + 1600 + Math.random() * 2600;
      }
      if (speaking) lookTo = { x: lookTo.x * 0.9, y: 0 };
      look = { x: look.x + (lookTo.x - look.x) * 0.12, y: look.y + (lookTo.y - look.y) * 0.12 };
      if (!still && now > nextBlink) {
        blinkAt = now;
        nextBlink = now + 2600 + Math.random() * 3500;
      }
      const blinking = blinkAt < 0 ? 1 : Math.min(1, (now - blinkAt) / 150);
      const lid = 1 - Math.sin(Math.PI * blinking) * 0.92;
      const open = Math.max(0.06, EYE_OPEN[current] * lid * (1 + level * 0.6));
      [158, 242].forEach((x, i) => {
        eyeRefs.current[i]?.setAttribute(
          "transform",
          `translate(${(x + look.x).toFixed(1)} ${(192 + look.y).toFixed(1)}) scale(${(1 + level * 0.25).toFixed(3)} ${open.toFixed(3)})`
        );
        pupilRefs.current[i]?.setAttribute("rx", (6 + level * 10).toFixed(1));
      });
      const tilt = BROW_TILT[current];
      const lift = (-level * 10).toFixed(1);
      browRefs.current[0]?.setAttribute("transform", `translate(0 ${lift}) rotate(${tilt} 155 149)`);
      browRefs.current[1]?.setAttribute("transform", `translate(0 ${lift}) rotate(${-tilt} 245 149)`);
      haloRef.current?.setAttribute(
        "opacity",
        Math.min(1, (current === "night" ? 0.55 : 0.9) + level * 0.6).toFixed(2)
      );
      mouthHeights(bands, MOUTH_BARS, 4, 30).forEach((height, i) => {
        const bar = mouthRefs.current[i];
        bar?.setAttribute("height", height.toFixed(1));
        bar?.setAttribute("y", (270 - height / 2).toFixed(1));
      });
      return bob;
    };

    const drawRing = (now: number, level: number, bob: number) => {
      const { context, width, height } = ring;
      context.clearRect(0, 0, width, height);
      if (width === 0) return;
      // The canvas reaches past the face by the same share on each side, so the head sits in
      // its middle; the mask's centre is a little above the middle of the drawing.
      const cx = width / 2;
      const cy = height * 0.49 + bob * (height / 600);
      const radius = Math.min(width, height) * 0.29;
      const gradient = context.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
      gradient.addColorStop(0, colours.a);
      gradient.addColorStop(1, colours.b);
      context.strokeStyle = gradient;
      context.lineCap = "round";
      context.shadowColor = colours.a;
      context.shadowBlur = 6 + level * 30;
      context.globalAlpha = Math.min(1, 0.25 + level * 1.2);
      context.lineWidth = 1.5;
      context.beginPath();
      context.arc(cx, cy, radius * 0.96, 0, Math.PI * 2);
      context.stroke();
      context.globalAlpha = 0.9;
      context.lineWidth = Math.max(2, radius * 0.022);
      const rays = 96;
      const turn = still ? 0 : now / 9000;
      context.beginPath();
      for (let i = 0; i < rays; i += 1) {
        const folded = Math.abs((i % (rays / 2)) - rays / 4) / (rays / 4);
        const value = bands[Math.floor(folded * (JUDGE_BANDS * 0.6))] ?? 0;
        const angle = (i / rays) * Math.PI * 2 + turn;
        const reach = radius * (0.04 + Math.min(1, value) * 0.46);
        context.moveTo(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
        context.lineTo(cx + Math.cos(angle) * (radius + reach), cy + Math.sin(angle) * (radius + reach));
      }
      context.stroke();
      context.shadowBlur = 0;
      context.globalAlpha = 1;
    };

    const drawWave = (level: number) => {
      const { context, width, height } = wave;
      context.clearRect(0, 0, width, height);
      if (width === 0) return;
      const gradient = context.createLinearGradient(0, 0, width, 0);
      gradient.addColorStop(0, colours.a);
      gradient.addColorStop(0.5, colours.b);
      gradient.addColorStop(1, colours.a);
      context.fillStyle = gradient;
      context.shadowColor = colours.a;
      context.shadowBlur = 4 + level * 20;
      const count = Math.max(16, Math.min(72, Math.floor(width / 6)));
      const step = width / count;
      for (let i = 0; i < count; i += 1) {
        const distance = Math.abs(i - (count - 1) / 2) / (count / 2);
        const value = (bands[Math.floor(distance * JUDGE_BANDS * 0.7)] ?? 0) * (1 - distance * 0.35);
        const bar = Math.max(2, value * height * 0.92);
        context.globalAlpha = Math.min(1, 0.35 + value * 1.3);
        context.beginPath();
        const x = i * step + step * 0.2;
        // Older television browsers lack rounded rectangles.
        if (typeof context.roundRect === "function") {
          context.roundRect(x, (height - bar) / 2, step * 0.6, bar, step * 0.3);
        } else {
          context.rect(x, (height - bar) / 2, step * 0.6, bar);
        }
        context.fill();
      }
      context.globalAlpha = 1;
      context.shadowBlur = 0;
    };

    const tick = (now: number) => {
      frame = window.requestAnimationFrame(tick);
      if (now - last < FRAME_MS) return;
      last = now;
      const current = moodRef.current;
      if (colours.mood !== current) {
        const style = window.getComputedStyle(root);
        colours = {
          mood: current,
          eye: style.getPropertyValue("--judge-eye").trim(),
          a: style.getPropertyValue("--judge-ring-a").trim(),
          b: style.getPropertyValue("--judge-ring-b").trim(),
        };
      }
      const speaking = getVoiceActivity().speaking;
      listen(now, speaking);
      const level = loudness(bands);
      const bob = drawFace(now, level, speaking, current);
      drawRing(now, level, bob);
      drawWave(level);
    };
    frame = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);

  return (
    <figure
      ref={rootRef}
      className={`tv-judge tv-judge--${mood} ${activity.speaking ? "tv-judge--speaking" : ""}`}
      data-testid="tv-judge"
    >
      <div className="tv-judge__face">
        <canvas ref={ringRef} className="tv-judge__ring" aria-hidden="true" />
        <svg className="tv-judge__mask" viewBox="0 0 400 430" aria-hidden="true">
          <defs>
            <linearGradient id={`${id}-glass`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" className="tv-judge__stop-glass-top" />
              <stop offset="1" className="tv-judge__stop-glass-bottom" />
            </linearGradient>
            <linearGradient id={`${id}-gold`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" className="tv-judge__stop-gold-light" />
              <stop offset="0.5" className="tv-judge__stop-gold" />
              <stop offset="1" className="tv-judge__stop-gold-deep" />
            </linearGradient>
            <radialGradient id={`${id}-eye`}>
              <stop offset="0" className="tv-judge__stop-shine" />
              <stop offset="0.35" className="tv-judge__stop-eye" />
              <stop offset="1" className="tv-judge__stop-eye-fade" />
            </radialGradient>
            <linearGradient id={`${id}-robe`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" className="tv-judge__stop-robe" />
              <stop offset="1" className="tv-judge__stop-robe-deep" />
            </linearGradient>
            <filter id={`${id}-glow`} x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          <g ref={bobRef}>
            <path
              d="M70 430 L112 338 Q200 372 288 338 L330 430 Z"
              fill={url("robe")}
              stroke={url("gold")}
              strokeWidth="1.5"
              strokeOpacity="0.6"
            />
            <path d="M140 342 L200 410 L260 342" fill="none" stroke={url("gold")} strokeWidth="2.5" opacity="0.85" />
            <path
              d="M176 352 L200 364 L224 352 L224 376 L200 364 L176 376 Z"
              fill={url("gold")}
              filter={url("glow")}
            />
            <g ref={haloRef} filter={url("glow")}>
              <ellipse cx="200" cy="66" rx="104" ry="16" fill="none" stroke={url("gold")} strokeWidth="3" />
              <path d="M150 54 l8 -18 l8 18 Z M192 50 l8 -26 l8 26 Z M234 54 l8 -18 l8 18 Z" fill={url("gold")} />
            </g>
            <rect
              x="96"
              y="84"
              width="208"
              height="250"
              rx="100"
              fill={url("glass")}
              stroke={url("gold")}
              strokeWidth="1.6"
              strokeOpacity="0.7"
            />
            <path className="tv-judge__gleam" d="M130 120 Q160 94 205 92" fill="none" strokeWidth="6" strokeLinecap="round" />
            <path
              ref={(el) => {
                browRefs.current[0] = el;
              }}
              d="M128 146 L182 152"
              stroke={url("gold")}
              strokeWidth="4"
              strokeLinecap="round"
            />
            <path
              ref={(el) => {
                browRefs.current[1] = el;
              }}
              d="M218 152 L272 146"
              stroke={url("gold")}
              strokeWidth="4"
              strokeLinecap="round"
            />
            <rect className="tv-judge__visor" x="110" y="160" width="180" height="64" rx="32" />
            {[158, 242].map((x, i) => (
              <g
                key={x}
                ref={(el) => {
                  eyeRefs.current[i] = el;
                }}
                transform={`translate(${x} 192)`}
              >
                <ellipse rx="30" ry="16" fill={url("eye")} opacity="0.9" />
                <ellipse
                  ref={(el) => {
                    pupilRefs.current[i] = el;
                  }}
                  className="tv-judge__pupil"
                  rx="8"
                  ry="8"
                />
              </g>
            ))}
            <path
              d="M122 246 l10 8 l-10 8 M278 246 l-10 8 l10 8"
              fill="none"
              stroke={url("gold")}
              strokeWidth="2.5"
              strokeLinecap="round"
              opacity="0.8"
            />
            <rect className="tv-judge__mouth" x="146" y="250" width="108" height="40" rx="20" stroke={url("gold")} />
            <g filter={url("glow")}>
              {Array.from({ length: MOUTH_BARS }, (_, i) => (
                <rect
                  key={i}
                  ref={(el) => {
                    mouthRefs.current[i] = el;
                  }}
                  className="tv-judge__voice"
                  x={156 + i * 8.4}
                  y="268"
                  width="5"
                  height="4"
                  rx="2.5"
                />
              ))}
            </g>
          </g>
        </svg>
      </div>
      <canvas ref={waveRef} className="tv-judge__wave" aria-hidden="true" />
      <figcaption className="party-badge tv-judge__caption">
        <span className="tv-judge__dot" aria-hidden="true" />
        {t("tv.judge.name")} · {t(activity.speaking ? "tv.judge.speaking" : "tv.judge.waiting")}
      </figcaption>
    </figure>
  );
}
