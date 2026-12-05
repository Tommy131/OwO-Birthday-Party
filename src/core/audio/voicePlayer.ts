/**
 * Plays spoken sentences one after another on one audio element: the cached clip when there is
 * one, the browser's voice otherwise. iOS only lets an element sound after it was started by a
 * tap, so the same element is reused and `unlockVoice` is called from the switch.
 */
import type { SupportedLocale } from "@domain/types";
import { speakWithBrowser, stopSpeaking } from "@core/ui/speech";
import { getSharedAudio } from "./sharedAudio";

export interface SpokenSegment {
  text: string;
  url: string | null;
}

/** A tenth of a second of silence, enough to unlock the element. */
const SILENCE = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=";

let element: HTMLAudioElement | null = null;
let generation = 0;
let tail: Promise<void> = Promise.resolve();
let finishCurrent: (() => void) | null = null;

/** What the voice is doing right now, for the judge on the big screen. */
export interface VoiceActivity {
  speaking: boolean;
  /** A cached clip, or the browser's own voice (which gives no sound samples). */
  source: "clip" | "browser" | null;
}

const SILENT: VoiceActivity = { speaking: false, source: null };
let activity: VoiceActivity = SILENT;
const listeners = new Set<() => void>();
/** When the browser voice last reported a word, from `performance.now()`. */
let lastPulse = 0;

function setActivity(next: VoiceActivity): void {
  if (next.speaking === activity.speaking && next.source === activity.source) return;
  activity = next;
  listeners.forEach((listener) => listener());
}

export function getVoiceActivity(): VoiceActivity {
  return activity;
}

export function subscribeVoiceActivity(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function lastVoicePulse(): number {
  return lastPulse;
}

let analyserWanted = false;
let analyser: AnalyserNode | null = null;

/**
 * Lets clips sound through the shared audio context, where an analyser can hear them. Only the
 * big screen asks for it, inside the tap that starts it: once routed, the element is silent
 * whenever that context is suspended, which phones would risk after every call or lock.
 */
export function enableVoiceAnalyser(): void {
  analyserWanted = true;
}

/** The analyser while a clip plays through it; `null` otherwise. */
export function voiceAnalyser(): AnalyserNode | null {
  return activity.source === "clip" ? analyser : null;
}

function routeThroughAnalyser(el: HTMLAudioElement): void {
  if (!analyserWanted || analyser) return;
  const ctx = getSharedAudio();
  if (!ctx || ctx.state !== "running") return;
  try {
    const node = ctx.createAnalyser();
    node.fftSize = 2048;
    node.smoothingTimeConstant = 0.72;
    node.minDecibels = -88;
    node.maxDecibels = -24;
    // An element can be connected once; from then on it always plays through this node.
    ctx.createMediaElementSource(el).connect(node);
    node.connect(ctx.destination);
    analyser = node;
  } catch {
    // The judge falls back to a voiceprint timed to the sentence.
  }
}

function audio(): HTMLAudioElement {
  element ??= new Audio();
  return element;
}

export function unlockVoice(): void {
  const el = audio();
  el.src = SILENCE;
  void el.play()?.catch(() => {});
}

export function stopVoice(): void {
  generation += 1;
  tail = Promise.resolve();
  element?.pause();
  stopSpeaking();
  finishCurrent?.();
  setActivity(SILENT);
}

function playClip(url: string): Promise<boolean> {
  const el = audio();
  routeThroughAnalyser(el);
  return new Promise((resolve) => {
    const done = (ok: boolean) => {
      el.onended = null;
      el.onerror = null;
      finishCurrent = null;
      resolve(ok);
    };
    finishCurrent = () => done(true);
    el.onended = () => done(true);
    el.onerror = () => done(false);
    el.src = url;
    const started = el.play();
    started?.catch(() => done(false));
  });
}

function readAloud(text: string, locale: SupportedLocale): Promise<void> {
  return new Promise((resolve) => {
    finishCurrent = () => {
      finishCurrent = null;
      resolve();
    };
    speakWithBrowser(
      text,
      locale,
      () => finishCurrent?.(),
      () => {
        lastPulse = performance.now();
      }
    );
  });
}

/** `after`: wait for what is being said instead of cutting it off. */
export function say(
  segments: readonly SpokenSegment[],
  locale: SupportedLocale,
  options: { after?: boolean } = {}
): void {
  if (!options.after) stopVoice();
  const mine = generation;
  tail = tail.then(async () => {
    for (const segment of segments) {
      if (mine !== generation) return;
      let played = false;
      if (segment.url) {
        setActivity({ speaking: true, source: "clip" });
        played = await playClip(segment.url);
      }
      if (!played && mine === generation) {
        setActivity({ speaking: true, source: "browser" });
        await readAloud(segment.text, locale);
      }
    }
    if (mine === generation) setActivity(SILENT);
  });
}
