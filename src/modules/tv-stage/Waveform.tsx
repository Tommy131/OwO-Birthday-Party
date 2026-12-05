/**
 * A flowing wave for the song that plays. The sound itself comes out of Spotify, so the page
 * never hears it: the shape is made up from the song (each one gets its own tempo and ripple)
 * and from where it is, and it settles flat while the song rests. Decoration only.
 */
import { useEffect, useRef } from "react";

export type WaveVariant = "stage" | "corner";

interface WaveformProps {
  /** Same song, same movement. */
  seed: string;
  playing: boolean;
  /** The song's position right now, in milliseconds. */
  clock: () => number;
  variant: WaveVariant;
}

/** A television does not need more than this, and it leaves time for the rest of the page. */
const FRAME_MS = 1000 / 40;
const COLOURS = [
  "--lyric-calm-to",
  "--lyric-calm-from",
  "--lyric-bright-to",
  "--lyric-quick-from",
  "--lyric-quick-to",
];

/** A small stable number from the song's id. */
export function waveSeed(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
  }
  return (hash >>> 0) % 1000;
}

/** Height of one bar, 0 to 1, at `seconds` into the song; `at` is its place from 0 to 1. */
export function barLevel(seed: number, at: number, seconds: number): number {
  const beatsPerSecond = (88 + (seed % 48)) / 60;
  // A kick on every beat that dies away before the next one.
  const beat = Math.pow(1 - ((seconds * beatsPerSecond) % 1), 3);
  const ripple =
    Math.sin(at * (9 + (seed % 7)) + seconds * 2.1 + seed) * 0.5 +
    Math.sin(at * (23 + (seed % 11)) - seconds * 3.4) * 0.3 +
    Math.sin(at * 4 + seconds * 1.3 + seed * 0.7) * 0.2;
  // Taller in the middle, like a held chord.
  const envelope = 0.35 + 0.65 * Math.sin(Math.PI * at);
  const level = (0.32 + Math.abs(ripple) * 0.55 + beat * 0.45 * (1 - at * 0.5)) * envelope;
  return Math.max(0.04, Math.min(1, level));
}

function paint(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  colours: string[],
  seed: number,
  seconds: number,
  strength: number
): void {
  context.clearRect(0, 0, width, height);
  const gradient = context.createLinearGradient(0, 0, width, 0);
  colours.forEach((colour, i) => gradient.addColorStop(i / Math.max(1, colours.length - 1), colour));
  const middle = height / 2;

  // Two soft ribbons behind the bars.
  for (const [alpha, speed, reach] of [
    [0.22, 0.9, 0.46],
    [0.16, -0.6, 0.34],
  ] as const) {
    context.beginPath();
    context.moveTo(0, middle);
    for (let x = 0; x <= width; x += width / 64) {
      const at = x / width;
      const swell = Math.sin(at * 7 + seconds * speed * 2 + seed) * Math.sin(Math.PI * at);
      context.lineTo(x, middle - swell * height * reach * strength);
    }
    for (let x = width; x >= 0; x -= width / 64) {
      const at = x / width;
      const swell = Math.sin(at * 7 + seconds * speed * 2 + seed) * Math.sin(Math.PI * at);
      context.lineTo(x, middle + swell * height * reach * 0.6 * strength);
    }
    context.closePath();
    context.globalAlpha = alpha;
    context.fillStyle = gradient;
    context.fill();
  }

  // Rounded bars, mirrored around the middle line.
  const bars = Math.max(12, Math.min(72, Math.floor(width / 12)));
  const step = width / bars;
  context.globalAlpha = 0.95;
  context.strokeStyle = gradient;
  context.lineCap = "round";
  context.lineWidth = Math.max(2, step * 0.5);
  context.beginPath();
  for (let i = 0; i < bars; i += 1) {
    const x = (i + 0.5) * step;
    const level = barLevel(seed, (i + 0.5) / bars, seconds) * strength;
    const half = Math.max(0.5, (level * (height - context.lineWidth)) / 2);
    context.moveTo(x, middle - half);
    context.lineTo(x, middle + half);
  }
  context.stroke();
  context.globalAlpha = 1;
}

export function Waveform({ seed, playing, clock, variant }: WaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const number = waveSeed(seed);
    let strength = playing ? 1 : 0.12;
    let frame = 0;
    let last = 0;
    let width = 0;
    let height = 0;

    const draw = (seconds: number) => {
      const style = window.getComputedStyle(canvas);
      const colours = COLOURS.map((name) => style.getPropertyValue(name).trim()).filter(Boolean);
      if (width > 0 && colours.length > 0) {
        paint(context, width, height, colours, number, seconds, strength);
      }
    };
    const size = () => {
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      draw(clock() / 1000);
    };
    const tick = (now: number) => {
      frame = window.requestAnimationFrame(tick);
      if (now - last < FRAME_MS) return;
      last = now;
      // Rises and settles instead of jumping when the song starts or stops.
      strength += ((playing ? 1 : 0.12) - strength) * 0.12;
      draw(clock() / 1000);
    };

    size();
    const observer = new ResizeObserver(size);
    observer.observe(canvas);
    if (!still) frame = window.requestAnimationFrame(tick);
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frame);
    };
  }, [seed, playing, clock]);

  return <canvas ref={canvasRef} className={`waveform waveform--${variant}`} aria-hidden="true" />;
}
