import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { VoiceService } from "../../../server/features/ai-host/application/voiceService.js";
import type { LocalTtsPort } from "../../../server/features/ai-host/domain/ports.js";
import {
  matchParts,
  staticParts,
  tutorialPages,
} from "../../../server/features/ai-host/domain/voiceCatalog.js";
import { VoiceClipStore } from "../../../server/features/ai-host/infrastructure/voiceClipStore.js";
import { loadDictionaries } from "../../../server/framework/localeText.js";
import { createLogger } from "../../../server/framework/logger.js";

const dictionaries = loadDictionaries();
const content = {
  triviaQuestions: [{ en: "Cake?", "zh-CN": "蛋糕？", de: "Kuchen?", id: "Kue?" }],
  coDrawThemes: [],
};

function setup(options: { fail?: boolean } = {}) {
  const spoken: string[] = [];
  const tts: LocalTtsPort = {
    voiceFor: (locale) => (locale === "id" ? null : `voice-${locale}`),
    checkHealth: async () => true,
    async synthesize(text, locale) {
      spoken.push(text);
      return options.fail
        ? { mode: "browser-speech-fallback", fallbackText: text, locale }
        : { mode: "cosyvoice-audio", audioBase64: "UklGRg==", fallbackText: text, locale };
    },
  };
  const store = new VoiceClipStore(fs.mkdtempSync(path.join(os.tmpdir(), "owo-voice-")));
  const service = new VoiceService({
    tts,
    store,
    dictionaries: () => dictionaries,
    content: () => content,
    limits: () => [{ kind: "trivia", min: 1, max: 15 }],
    logger: createLogger("test-voice"),
    waitMs: 2000,
  });
  return { service, spoken, store };
}

describe("Cached narration", () => {
  it("synthesizes a sentence once and serves it from disk afterwards", async () => {
    const { service, spoken, store } = setup();
    const [first, second] = await Promise.all([
      service.segments(["天黑请闭眼"], "zh-CN"),
      service.segments(["天黑请闭眼"], "zh-CN"),
    ]);
    expect(first).toEqual(second);
    expect(first[0]?.url).toMatch(/^\/api\/voice\/clips\/[a-f0-9]{64}\.wav$/);
    expect(await service.segments(["天黑请闭眼"], "zh-CN")).toEqual(first);
    expect(spoken).toEqual(["天黑请闭眼"]);
    expect(store.find(path.basename(first[0]!.url!, ".wav"))).not.toBeNull();
    expect(store.find("../../party")).toBeNull();
  });

  it("speaks numbers as words while the shown text keeps its digits", async () => {
    const { service, spoken } = setup();
    const [segment] = await service.segments(["第 2 轮"], "zh-CN");
    expect(segment?.text).toBe("第 2 轮");
    expect(spoken).toEqual(["第二轮"]);
  });

  it("clears everything and names new clips differently, so cached copies are not replayed", async () => {
    const { service, spoken, store } = setup();
    const [before] = await service.segments(["hello"], "en");
    expect(service.clear()).toBe(1);
    expect(store.find(path.basename(before!.url!, ".wav"))).toBeNull();

    const [after] = await service.segments(["hello"], "en");
    expect(after?.url).not.toBe(before?.url);
    expect(spoken).toEqual(["hello", "hello"]);
    expect(service.status()).toMatchObject({ running: false, total: 0 });
  });

  it("returns the text without a clip when there is no voice or synthesis fails", async () => {
    const without = setup();
    expect(await without.service.segments(["Selamat"], "id")).toEqual([
      { text: "Selamat", url: null },
    ]);
    expect(without.spoken).toHaveLength(0);

    const failing = setup({ fail: true });
    expect((await failing.service.segments(["hi"], "en"))[0]?.url).toBeNull();
    await failing.service.segments(["hi"], "en");
    expect(failing.spoken).toEqual(["hi"]);
  });

  it("prepares the sentences without names in every language that has a voice", async () => {
    const { service, spoken } = setup();
    const status = service.prewarmStatic();
    expect(status.running).toBe(true);
    await expect.poll(() => service.status().running).toBe(false);
    expect(service.status()).toMatchObject({ failed: 0, done: status.total });
    expect(spoken).toContain("Cake?");
    expect(spoken).toContain("Kuchen?");
    expect(spoken).not.toContain("Kue?");
    expect(spoken.every((text) => !text.includes("{{"))).toBe(true);
  });

  it("only names keys that exist, and never anything private", () => {
    const parts = [
      ...staticParts(content),
      ...matchParts("werewolf", ["Anna"], 0),
      ...matchParts("undercover", ["Anna"], 0),
      ...matchParts("draw_guess", ["Anna"], 2),
      ...matchParts("draw_chain", ["A", "B", "C"], 0),
    ];
    const keys = parts.flatMap((part) => ("key" in part ? [part.key] : []));
    for (const key of keys) {
      expect(key.startsWith("games.narrate.")).toBe(true);
      expect(dictionaries.en[key], key).toBeDefined();
    }
    expect(tutorialPages(Object.keys(dictionaries.en), [{ kind: "co_draw", min: 2, max: 15 }]))
      .toHaveLength(4);
  });
});
