import type { SupportedLocale } from "@domain/types";

const SPEECH_LANG: Record<SupportedLocale, string> = {
  "zh-CN": "zh-CN",
  de: "de-DE",
  id: "id-ID",
  en: "en-US",
};

export function canSpeak(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function stopSpeaking(): void {
  if (canSpeak()) window.speechSynthesis.cancel();
}

/** Reads text with the browser's own voice for the language. */
export function speakWithBrowser(
  text: string,
  locale: SupportedLocale,
  onDone?: () => void,
  /** Each word or syllable as the voice reaches it, where the browser reports them. */
  onBoundary?: () => void
): void {
  if (!canSpeak()) {
    onDone?.();
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = SPEECH_LANG[locale];
    if (onBoundary) utterance.onboundary = onBoundary;
    if (onDone) {
      utterance.onend = onDone;
      utterance.onerror = onDone;
    }
    window.speechSynthesis.speak(utterance);
  } catch {
    // speech is a convenience; the text is on screen anyway
    onDone?.();
  }
}
