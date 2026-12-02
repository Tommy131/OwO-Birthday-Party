import type { AppConfig } from "../../../framework/config.js";
import type { SupportedLocale } from "../../auth/domain/types.js";
import type {
  AiServiceStatus,
  GameProgressSnapshot,
  LocalAnalystPort,
  LocalTtsPort,
  NarrationResult,
  TtsAudioResult,
} from "../domain/ports.js";

export class AiHostService {
  constructor(
    private readonly config: AppConfig,
    private readonly ttsPort: LocalTtsPort,
    private readonly analystPort: LocalAnalystPort
  ) {}

  async getStatus(): Promise<AiServiceStatus> {
    const [reachable, llmReachable] = await Promise.all([
      this.ttsPort.checkHealth(),
      this.analystPort.checkHealth(),
    ]);
    return {
      cosyVoice: {
        enabled: this.config.cosyVoiceEnabled,
        reachable,
        baseUrl: this.config.cosyVoiceBaseUrl,
      },
      localLlm: {
        enabled: this.config.localLlmEnabled,
        reachable: llmReachable,
        model: this.config.localLlmModel,
      },
    };
  }

  narrate(snapshot: GameProgressSnapshot): Promise<NarrationResult> {
    return this.analystPort.narrateProgress(snapshot);
  }

  translate(
    text: string,
    source: SupportedLocale,
    targets: SupportedLocale[]
  ): Promise<Partial<Record<SupportedLocale, string>>> {
    return this.analystPort.translateText(text, source, targets);
  }

  async speakText(text: string, locale: SupportedLocale): Promise<TtsAudioResult> {
    return this.ttsPort.synthesize(text, locale);
  }
}
