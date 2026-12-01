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
  source: "chatgpt-cli" | "template-fallback";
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
  chatGptCli: {
    enabled: boolean;
    command: string;
  };
}

export interface LocalTtsPort {
  synthesize(text: string, locale: SupportedLocale): Promise<TtsAudioResult>;
  checkHealth(): Promise<boolean>;
}

export interface LocalAnalystPort {
  narrateProgress(snapshot: GameProgressSnapshot): Promise<NarrationResult>;
  /** Returns only the translations that really succeeded; never placeholder text. */
  translateText(
    text: string,
    source: SupportedLocale,
    targets: SupportedLocale[]
  ): Promise<Partial<Record<SupportedLocale, string>>>;
}
