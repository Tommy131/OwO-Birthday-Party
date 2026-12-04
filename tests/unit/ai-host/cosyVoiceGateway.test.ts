import { afterEach, describe, expect, it, vi } from "vitest";
import { CosyVoiceAdapter } from "../../../server/features/ai-host/infrastructure/cosyVoiceAdapter.js";
import { loadConfig, type AppConfig } from "../../../server/framework/config.js";
import { createLogger } from "../../../server/framework/logger.js";

const logger = createLogger("test-tts-gateway");

const config = (overrides: Partial<AppConfig> = {}) =>
  loadConfig(
    {
      cosyVoiceEnabled: true,
      cosyVoiceBaseUrl: "http://gateway.test:8787",
      localLlmBaseUrl: "http://gateway.test:8787",
      localLlmApiKey: "sk-shared",
      ...overrides,
    },
    logger,
    {}
  );

interface Call {
  url: string;
  method: string;
  authorization: string | undefined;
  body: unknown;
}

/** A stand-in gateway; `statuses` are returned by successive job polls (the last one repeats). */
function stubGateway(statuses: string[], speechEnabled = true): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
    const url = String(input).replace("http://gateway.test:8787", "");
    calls.push({
      url,
      method: init.method ?? "GET",
      authorization: (init.headers as Record<string, string>).Authorization,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    });
    const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
    if (url === "/api/v1/models") return json({ object: "list", data: [] });
    if (url === "/api/v1/capabilities") {
      return json({ entries: [{ id: "audio-speech", enabled: speechEnabled }] });
    }
    if (url === "/api/v1/audio/speech") return json({ id: "vjob_1", status: "queued" }, 202);
    if (url === "/api/v1/jobs/vjob_1/result") return new Response("RIFF-audio", { status: 200 });
    if (url === "/api/v1/jobs/vjob_1/cancel") return json({ canceled: true });
    const status = statuses.length > 1 ? statuses.shift() : statuses[0];
    return json({ status });
  });
  return calls;
}

describe("CosyVoice through the owo-ai-studio gateway", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("submits an SFT job with the language's speaker, polls it and returns the audio", async () => {
    const calls = stubGateway(["running", "done"]);
    const res = await new CosyVoiceAdapter(config(), logger).synthesize("天黑请闭眼", "zh-CN");

    expect(res).toMatchObject({
      mode: "cosyvoice-audio",
      mimeType: "audio/wav",
      audioBase64: Buffer.from("RIFF-audio").toString("base64"),
    });
    expect(calls[0]).toMatchObject({
      url: "/api/v1/audio/speech",
      method: "POST",
      body: { text: "天黑请闭眼", model: "CosyVoice-300M-SFT", mode: "sft", speaker: "中文女" },
    });
    expect(calls.map((c) => c.url).slice(1)).toEqual([
      "/api/v1/jobs/vjob_1",
      "/api/v1/jobs/vjob_1",
      "/api/v1/jobs/vjob_1/result",
    ]);
    expect(calls.every((c) => c.authorization === "Bearer sk-shared")).toBe(true);
  });

  it("asks the gateway's Piper voice for German", async () => {
    const calls = stubGateway(["done"]);
    const res = await new CosyVoiceAdapter(config(), logger).synthesize("Gute Nacht", "de");
    expect(res.mode).toBe("cosyvoice-audio");
    expect(calls[0]?.body).toEqual({ text: "Gute Nacht", model: "piper:de_DE-thorsten-medium" });
  });

  it("leaves Indonesian to the browser voice unless a voice is configured", () => {
    expect(new CosyVoiceAdapter(config(), logger).voiceFor("id")).toBeNull();
  });

  it("leaves a language without a voice to the browser without calling the gateway", async () => {
    const calls = stubGateway(["done"]);
    const adapter = new CosyVoiceAdapter(config({ ttsModelDe: "", ttsModelId: "" }), logger);
    for (const locale of ["de", "id"] as const) {
      expect((await adapter.synthesize("Hallo", locale)).mode).toBe("browser-speech-fallback");
    }
    expect(calls).toHaveLength(0);
  });

  it("falls back on a failed job and cancels one that outlives the time budget", async () => {
    const failed = stubGateway(["error"]);
    const adapter = new CosyVoiceAdapter(config(), logger);
    expect((await adapter.synthesize("hi", "en")).mode).toBe("browser-speech-fallback");
    expect(failed.some((c) => c.url.endsWith("/cancel"))).toBe(false);

    const stuck = stubGateway(["running"]);
    const impatient = new CosyVoiceAdapter(config({ cosyVoiceTimeoutMs: 500 }), logger);
    expect((await impatient.synthesize("hi", "en")).mode).toBe("browser-speech-fallback");
    expect(stuck.at(-1)).toMatchObject({ url: "/api/v1/jobs/vjob_1/cancel", method: "POST" });
  });

  it("never sends the language model's key to a different host", async () => {
    const calls = stubGateway(["done"]);
    await new CosyVoiceAdapter(
      config({ localLlmBaseUrl: "http://other.test:8787" }),
      logger
    ).synthesize("hi", "en");
    expect(calls.every((c) => c.authorization === undefined)).toBe(true);
  });

  it("is reachable only while the gateway has speech switched on", async () => {
    stubGateway(["done"], true);
    expect(await new CosyVoiceAdapter(config(), logger).checkHealth()).toBe(true);
    stubGateway(["done"], false);
    expect(await new CosyVoiceAdapter(config(), logger).checkHealth()).toBe(false);
  });
});
