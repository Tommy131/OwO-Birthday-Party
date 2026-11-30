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
    const reachable = await this.ttsPort.checkHealth();
    return {
      cosyVoice: {
        enabled: this.config.cosyVoiceEnabled,
        reachable,
        baseUrl: this.config.cosyVoiceBaseUrl,
      },
      chatGptCli: {
        enabled: this.config.chatGptCliEnabled,
        command: this.config.chatGptCliCommand,
      },
    };
  }

  async narrateAndSpeak(snapshot: GameProgressSnapshot): Promise<{
    narration: NarrationResult;
    audio: TtsAudioResult;
  }> {
    const narration = await this.analystPort.narrateProgress(snapshot);
    const audio = await this.ttsPort.synthesize(narration.text, narration.locale);
    return { narration, audio };
  }

  async speakText(text: string, locale: SupportedLocale): Promise<TtsAudioResult> {
    return this.ttsPort.synthesize(text, locale);
  }
}
