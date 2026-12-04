import { z } from "zod";
import type { AppConfig } from "../../../framework/config.js";
import type { Logger } from "../../../framework/logger.js";
import type { SupportedLocale } from "../../auth/domain/types.js";
import type { LocalTtsPort, TtsAudioResult } from "../domain/ports.js";

const POLL_INTERVAL_MS = 300;
// The gateway refreshes its cluster peers before listing models, which alone can take 2 s.
const HEALTH_TIMEOUT_MS = 5000;
const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

const submitSchema = z.object({ id: z.string().regex(/^[A-Za-z0-9_-]+$/) });
const jobSchema = z.object({
  status: z.enum(["queued", "running", "done", "error", "canceled"]),
  error: z.string().optional(),
});
const catalogSchema = z.object({
  entries: z.array(z.object({ id: z.string(), enabled: z.boolean() })),
});

/**
 * The key for the speech API. The language model's key is reused only when both point at the same
 * gateway, so it is never sent to another host.
 */
function gatewayKey(config: AppConfig): string {
  if (config.cosyVoiceApiKey) {
    return config.cosyVoiceApiKey;
  }
  return config.cosyVoiceBaseUrl === config.localLlmBaseUrl ? config.localLlmApiKey : "";
}

/**
 * The speech request for a language: a CosyVoice preset speaker for Chinese and English, a Piper
 * voice for German and Indonesian. `null` when none is configured (the browser voice reads it).
 */
function speechRequest(
  config: AppConfig,
  locale: SupportedLocale
): { model: string; mode?: "sft"; speaker?: string } | null {
  if (locale === "de" || locale === "id") {
    const model = locale === "de" ? config.ttsModelDe : config.ttsModelId;
    return model ? { model } : null;
  }
  const speaker = locale === "zh-CN" ? config.cosyVoiceSpeakerZh : config.cosyVoiceSpeakerEn;
  // The gateway's default model has no preset speakers, so all three are always sent.
  return speaker ? { model: config.cosyVoiceModel, mode: "sft", speaker } : null;
}

/** Speech behind the owo-ai-studio gateway: an async job (submit, poll, download). */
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
      const signal = AbortSignal.timeout(HEALTH_TIMEOUT_MS);
      // `models` proves the key is accepted; the public catalog says whether speech is switched on.
      const [models, catalog] = await Promise.all([
        this.request("/api/v1/models", signal),
        this.request("/api/v1/capabilities", signal),
      ]);
      await models.arrayBuffer();
      return catalogSchema
        .parse(await catalog.json())
        .entries.some((entry) => entry.id === "audio-speech" && entry.enabled);
    } catch {
      return false;
    }
  }

  voiceFor(locale: SupportedLocale): string | null {
    const request = this.config.cosyVoiceEnabled ? speechRequest(this.config, locale) : null;
    return request ? `${request.model}/${request.speaker ?? ""}` : null;
  }

  async synthesize(
    text: string,
    locale: SupportedLocale,
    options: { timeoutMs?: number } = {}
  ): Promise<TtsAudioResult> {
    const fallback: TtsAudioResult = {
      mode: "browser-speech-fallback",
      fallbackText: text,
      locale,
    };
    const speech = speechRequest(this.config, locale);
    if (!this.config.cosyVoiceEnabled || !speech) {
      return fallback;
    }

    // One time budget for the whole submit → poll → download round trip.
    const signal = AbortSignal.timeout(options.timeoutMs ?? this.config.cosyVoiceTimeoutMs);
    let jobId = "";
    let finished = false;
    try {
      const submitted = await this.request("/api/v1/audio/speech", signal, { text, ...speech });
      jobId = submitSchema.parse(await submitted.json()).id;

      for (;;) {
        const job = jobSchema.parse(
          await (await this.request(`/api/v1/jobs/${jobId}`, signal)).json()
        );
        if (job.status === "done") {
          finished = true;
          break;
        }
        if (job.status === "error" || job.status === "canceled") {
          finished = true;
          throw new Error(`Speech job ${job.status}: ${job.error ?? "no reason given"}`);
        }
        await delay(POLL_INTERVAL_MS, signal);
      }

      const result = await this.request(`/api/v1/jobs/${jobId}/result`, signal);
      const audio = Buffer.from(await result.arrayBuffer());
      if (audio.length === 0 || audio.length > MAX_AUDIO_BYTES) {
        throw new Error(`Speech result has an unusable size (${audio.length} bytes)`);
      }
      return {
        mode: "cosyvoice-audio",
        mimeType: "audio/wav",
        audioBase64: audio.toString("base64"),
        fallbackText: text,
        locale,
      };
    } catch (error) {
      this.logger.warn("CosyVoice synthesis failed; falling back to browser speech", {
        reason: error instanceof Error ? error.message : String(error),
      });
      if (jobId && !finished) {
        this.cancel(jobId);
      }
      return fallback;
    }
  }

  /** The gateway runs speech jobs one at a time, so an abandoned job must not stay queued. */
  private cancel(jobId: string): void {
    void this.request(`/api/v1/jobs/${jobId}/cancel`, AbortSignal.timeout(2000), {}).catch(
      () => undefined
    );
  }

  /** GET, or POST when a body is given. Throws on any non-2xx reply. */
  private async request(path: string, signal: AbortSignal, body?: object): Promise<Response> {
    const headers: Record<string, string> = {};
    const key = gatewayKey(this.config);
    if (key) {
      headers.Authorization = `Bearer ${key}`;
    }
    const init: RequestInit = { headers, signal };
    if (body) {
      headers["Content-Type"] = "application/json";
      init.method = "POST";
      init.body = JSON.stringify(body);
    }
    const res = await fetch(`${this.config.cosyVoiceBaseUrl}${path}`, init);
    if (!res.ok) {
      await res.arrayBuffer().catch(() => undefined);
      throw new Error(`CosyVoice gateway HTTP ${res.status}`);
    }
    return res;
  }
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error("Speech synthesis timed out"));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error("Speech synthesis timed out"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}
