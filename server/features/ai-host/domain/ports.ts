import type { SupportedLocale } from "../../auth/domain/types.js";

export interface GameProgressSnapshot {
  gameType: "werewolf" | "undercover";
  phase: string;
  roundNumber: number;
  aliveCount: number;
  eliminatedNames: string[];
  winner?: string | undefined;
  locale: SupportedLocale;
}

export interface NarrationResult {
  text: string;
  source: "local-llm" | "template-fallback";
  locale: SupportedLocale;
}

export interface TtsAudioResult {
  mode: "cosyvoice-audio" | "browser-speech-fallback";
  mimeType?: string | undefined;
  audioBase64?: string | undefined;
  fallbackText: string;
  locale: SupportedLocale;
}

export interface AiServiceStatus {
  cosyVoice: {
    enabled: boolean;
    reachable: boolean;
    baseUrl: string;
  };
  localLlm: {
    enabled: boolean;
    reachable: boolean;
    model: string;
    baseUrl: string;
  };
}

export interface LocalTtsPort {
  /** Names the engine and voice used for a language (part of the cache key); `null` when none. */
  voiceFor(locale: SupportedLocale): string | null;
  synthesize(
    text: string,
    locale: SupportedLocale,
    options?: { timeoutMs?: number }
  ): Promise<TtsAudioResult>;
  checkHealth(): Promise<boolean>;
}

export interface LocalAnalystPort {
  checkHealth(): Promise<boolean>;
  narrateProgress(snapshot: GameProgressSnapshot): Promise<NarrationResult>;
  /** Returns only the translations that really succeeded; never placeholder text. */
  translateText(
    text: string,
    source: SupportedLocale,
    targets: SupportedLocale[]
  ): Promise<Partial<Record<SupportedLocale, string>>>;
}
