import { useEffect, useRef, useState } from "react";
import type { SupportedLocale } from "@domain/types";
import { speakWithBrowser, stopSpeaking } from "@core/ui/speech";
import { apiSend } from "@app/apiClient";

interface SpeechReply {
  mode: "cosyvoice-audio" | "browser-speech-fallback";
  mimeType?: string;
  audioBase64?: string;
}

/**
 * Reads every new announcement aloud on the shared screen: CosyVoice when the server has it,
 * the browser voice otherwise. It starts only after a tap, which also unlocks audio playback.
 */
export function useNarrator(text: string | null, locale: SupportedLocale) {
  const [enabled, setEnabled] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!enabled || !text) return;
    let cancelled = false;
    void (async () => {
      const res = await apiSend<SpeechReply>("/api/ai-host/speak", "POST", { text, locale });
      if (cancelled) return;
      if (res.ok && res.data.mode === "cosyvoice-audio" && res.data.audioBase64) {
        const audio = new Audio(
          `data:${res.data.mimeType ?? "audio/wav"};base64,${res.data.audioBase64}`
        );
        audioRef.current = audio;
        try {
          await audio.play();
          return;
        } catch {
          // blocked or undecodable: use the browser voice
        }
      }
      speakWithBrowser(text, locale);
    })();
    return () => {
      cancelled = true;
      audioRef.current?.pause();
      audioRef.current = null;
      stopSpeaking();
    };
  }, [enabled, text, locale]);

  return { enabled, toggle: () => setEnabled((v) => !v) };
}
