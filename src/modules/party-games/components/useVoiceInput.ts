import { useCallback, useEffect, useRef, useState } from "react";
import type { SupportedLocale } from "@domain/types";

export type MicPermissionState = "prompt" | "granted" | "denied" | "unsupported";
export type VoiceInputError = "permission" | "unsupported" | "network" | null;

const VOICE_LOCALE_MAP: Partial<Record<SupportedLocale, string>> = {
  "zh-CN": "zh-CN",
  en: "en-US",
  de: "de-DE",
};

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  readonly length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike {
  readonly error: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function voiceLangForLocale(locale: SupportedLocale): string | null {
  return VOICE_LOCALE_MAP[locale] ?? null;
}

export function isVoiceLocaleSupported(locale: SupportedLocale): boolean {
  return voiceLangForLocale(locale) !== null;
}

export async function requestMicPermission(): Promise<MicPermissionState> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    return "unsupported";
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    for (const track of stream.getTracks()) {
      track.stop();
    }
    return "granted";
  } catch {
    return "denied";
  }
}

export async function checkMicPermission(): Promise<MicPermissionState> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    return "unsupported";
  }
  if (!navigator.permissions?.query) {
    return "prompt";
  }
  try {
    const status = await navigator.permissions.query({ name: "microphone" as PermissionName });
    if (status.state === "granted" || status.state === "denied") {
      return status.state;
    }
    return "prompt";
  } catch {
    return "prompt";
  }
}

export interface UseVoiceInputOptions {
  locale: SupportedLocale;
  active: boolean;
  autoStart?: boolean;
  micPermission: MicPermissionState;
  onMicPermissionChange?: (next: MicPermissionState) => void;
  onTranscript: (text: string) => void;
}

export interface VoiceInputApi {
  supported: boolean;
  localeSupported: boolean;
  listening: boolean;
  interimText: string;
  error: VoiceInputError;
  startListening: () => void;
  stopListening: () => void;
  requestAndStart: () => void;
}

export function useVoiceInput({
  locale,
  active,
  autoStart = true,
  micPermission,
  onMicPermissionChange,
  onTranscript,
}: UseVoiceInputOptions): VoiceInputApi {
  const [listening, setListening] = useState(false);
  const [interimText, setInterimText] = useState("");
  const [error, setError] = useState<VoiceInputError>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;
  const onPermissionRef = useRef(onMicPermissionChange);
  onPermissionRef.current = onMicPermissionChange;
  const wasActiveRef = useRef(false);

  const speechLang = voiceLangForLocale(locale);
  const localeSupported = speechLang !== null;
  const supported = getSpeechRecognitionCtor() !== null;

  const stopListening = useCallback(() => {
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      try {
        rec.stop();
      } catch {
        // Already stopped.
      }
    }
    setListening(false);
    setInterimText("");
  }, []);

  const startListening = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor || !speechLang) {
      setError("unsupported");
      return;
    }
    if (recognitionRef.current) {
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = speechLang;
      rec.continuous = true;
      rec.interimResults = true;
      rec.onstart = () => {
        setListening(true);
        setError(null);
      };
      rec.onresult = (evt) => {
        let finalText = "";
        let interim = "";
        for (let i = evt.resultIndex; i < evt.results.length; i += 1) {
          const result = evt.results[i];
          if (!result) continue;
          const chunk = result[0]?.transcript ?? "";
          if (result.isFinal) {
            finalText += chunk;
          } else {
            interim += chunk;
          }
        }
        if (finalText.trim()) {
          onTranscriptRef.current(finalText.trim());
        }
        setInterimText(interim.trim());
      };
      rec.onerror = (evt) => {
        if (evt.error === "not-allowed" || evt.error === "service-not-allowed") {
          onPermissionRef.current?.("denied");
          setError("permission");
        } else if (evt.error !== "aborted" && evt.error !== "no-speech") {
          setError("network");
        }
        recognitionRef.current = null;
        setListening(false);
        setInterimText("");
      };
      rec.onend = () => {
        if (recognitionRef.current === rec) {
          recognitionRef.current = null;
        }
        setListening(false);
        setInterimText("");
      };
      recognitionRef.current = rec;
      rec.start();
    } catch {
      recognitionRef.current = null;
      setListening(false);
    }
  }, [speechLang]);

  const requestAndStart = useCallback(() => {
    if (!supported || !localeSupported) {
      setError("unsupported");
      return;
    }
    if (micPermission === "granted") {
      startListening();
      return;
    }
    void requestMicPermission().then((next) => {
      onPermissionRef.current?.(next);
      if (next === "granted") {
        startListening();
      } else if (next === "denied") {
        setError("permission");
      }
    });
  }, [supported, localeSupported, micPermission, startListening]);

  useEffect(() => {
    const enteredTurn = active && !wasActiveRef.current;
    wasActiveRef.current = active;
    if (!active) {
      stopListening();
      return;
    }
    if (enteredTurn && autoStart && supported && localeSupported && micPermission === "granted") {
      startListening();
    }
  }, [active, autoStart, supported, localeSupported, micPermission, startListening, stopListening]);

  useEffect(
    () => () => {
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      if (rec) {
        try {
          rec.abort();
        } catch {
          // Ignore cleanup errors.
        }
      }
    },
    []
  );

  return {
    supported,
    localeSupported,
    listening,
    interimText,
    error,
    startListening,
    stopListening,
    requestAndStart,
  };
}
