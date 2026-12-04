/**
 * Plays spoken sentences one after another on one audio element: the cached clip when there is
 * one, the browser's voice otherwise. iOS only lets an element sound after it was started by a
 * tap, so the same element is reused and `unlockVoice` is called from the switch.
 */
import type { SupportedLocale } from "@domain/types";
import { speakWithBrowser, stopSpeaking } from "@core/ui/speech";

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
}

function playClip(url: string): Promise<boolean> {
  const el = audio();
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
    speakWithBrowser(text, locale, () => finishCurrent?.());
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
      const played = segment.url ? await playClip(segment.url) : false;
      if (!played && mine === generation) await readAloud(segment.text, locale);
    }
  });
}
