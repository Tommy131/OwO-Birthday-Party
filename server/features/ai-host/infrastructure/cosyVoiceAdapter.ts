import type { AppConfig } from "../../../framework/config.js";
import type { Logger } from "../../../framework/logger.js";
import type { SupportedLocale } from "../../auth/domain/types.js";
import type { LocalTtsPort, TtsAudioResult } from "../domain/ports.js";

export class CosyVoiceAdapter implements LocalTtsPort {
  constructor(
    private readonly config: AppConfig,
    private readonly logger: Logger
  ) {}

  async checkHealth(): Promise<boolean> {
    if (!this.config.cosyVoiceEnabled) {
      return false;
    }
    try {
      const res = await fetch(`${this.config.cosyVoiceBaseUrl}/health`, {
        signal: AbortSignal.timeout(2000),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  async synthesize(text: string, locale: SupportedLocale): Promise<TtsAudioResult> {
    if (!this.config.cosyVoiceEnabled) {
      return {
        mode: "browser-speech-fallback",
        fallbackText: text,
        locale,
      };
    }

    try {
      const res = await fetch(`${this.config.cosyVoiceBaseUrl}/api/tts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          voice_id: this.config.cosyVoiceVoiceId,
          locale,
        }),
        signal: AbortSignal.timeout(this.config.cosyVoiceTimeoutMs),
      });

      if (!res.ok) {
        throw new Error(`CosyVoice HTTP ${res.status}`);
      }

      const contentType = res.headers.get("content-type") ?? "audio/wav";
      const arrayBuf = await res.arrayBuffer();
      const audioBase64 = Buffer.from(arrayBuf).toString("base64");
      return {
        mode: "cosyvoice-audio",
        mimeType: contentType,
        audioBase64,
        fallbackText: text,
        locale,
      };
    } catch (error) {
      this.logger.warn("CosyVoice synthesis failed; falling back to browser speech", {
        reason: error instanceof Error ? error.message : String(error),
      });
      return {
        mode: "browser-speech-fallback",
        fallbackText: text,
        locale,
      };
    }
  }
}
