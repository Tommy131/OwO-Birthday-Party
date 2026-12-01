import { describe, expect, it } from "vitest";
import { AiHostService } from "../../../server/features/ai-host/application/aiHostService.js";
import type { GameProgressSnapshot } from "../../../server/features/ai-host/domain/ports.js";
import { ChatGptCliAdapter } from "../../../server/features/ai-host/infrastructure/chatGptCliAdapter.js";
import { CosyVoiceAdapter } from "../../../server/features/ai-host/infrastructure/cosyVoiceAdapter.js";
import { loadConfig } from "../../../server/framework/config.js";
import { createLogger } from "../../../server/framework/logger.js";

const snapshot: GameProgressSnapshot = {
  gameType: "werewolf",
  phase: "night",
  roundNumber: 2,
  aliveCount: 8,
  eliminatedNames: ["Bob"],
  locale: "zh-CN",
};

describe("FR-6 / NFR-2 Local Compute AI Adapters (CosyVoice & ChatGPT CLI)", () => {
  const logger = createLogger("test-ai");

  it("falls back to localized deterministic templates when ChatGPT CLI is disabled or fails", async () => {
    const disabledCfg = loadConfig({ chatGptCliEnabled: false }, logger, {});
    const disabledAdapter = new ChatGptCliAdapter(disabledCfg, logger);
    const resDisabled = await disabledAdapter.narrateProgress(snapshot);
    expect(resDisabled.source).toBe("template-fallback");
    expect(resDisabled.text).toContain("第 2 轮");

    const enabledCfg = loadConfig({ chatGptCliEnabled: true, chatGptCliCommand: "chatgpt" }, logger, {});
    const failingAdapter = new ChatGptCliAdapter(enabledCfg, logger, async () => {
      throw new Error("CLI timeout");
    });
    const resFailed = await failingAdapter.narrateProgress({ ...snapshot, locale: "de" });
    expect(resFailed.source).toBe("template-fallback");
    expect(resFailed.text).toContain("Runde 2");
  });

  it("uses ChatGPT CLI output when enabled and healthy", async () => {
    const cfg = loadConfig({ chatGptCliEnabled: true, chatGptCliCommand: "chatgpt" }, logger, {});
    const okAdapter = new ChatGptCliAdapter(cfg, logger, async (cmd, args) => {
      expect(cmd).toBe("chatgpt");
      expect(args.join(" ")).toContain("werewolf");
      return "夜深了，狼人请悄悄睁眼！";
    });
    const res = await okAdapter.narrateProgress(snapshot);
    expect(res.source).toBe("chatgpt-cli");
    expect(res.text).toBe("夜深了，狼人请悄悄睁眼！");
  });

  it("falls back to browser speech synthesis when CosyVoice is disabled or unreachable", async () => {
    const cfg = loadConfig(
      { cosyVoiceEnabled: true, cosyVoiceBaseUrl: "http://127.0.0.1:59999", cosyVoiceTimeoutMs: 500 },
      logger,
      {}
    );
    const cosy = new CosyVoiceAdapter(cfg, logger);
    const cli = new ChatGptCliAdapter(cfg, logger);
    const service = new AiHostService(cfg, cosy, cli);

    const status = await service.getStatus();
    expect(status.cosyVoice.reachable).toBe(false);

    const narration = await service.narrate(snapshot);
    const audio = await service.speakText(narration.text, narration.locale);
    expect(audio.mode).toBe("browser-speech-fallback");
    expect(audio.fallbackText).toBe(narration.text);
  });
});
