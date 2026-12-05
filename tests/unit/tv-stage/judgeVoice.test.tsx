// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getVoiceActivity,
  lastVoicePulse,
  say,
  stopVoice,
  subscribeVoiceActivity,
  voiceAnalyser,
} from "@core/audio/voicePlayer";
import { JudgeAvatar } from "@modules/tv-stage/JudgeAvatar";

class FakeUtterance {
  lang = "";
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onboundary: (() => void) | null = null;
  constructor(public text: string) {}
}

let spoken: FakeUtterance[] = [];
const flush = () => act(async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
});

beforeEach(() => {
  spoken = [];
  vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
  Object.defineProperty(window, "speechSynthesis", {
    configurable: true,
    value: { speak: (u: FakeUtterance) => spoken.push(u), cancel: () => {} },
  });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  // jsdom draws nothing; the judge then skips its animation.
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  stopVoice();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("What the voice is doing", () => {
  it("reports the browser voice while it reads, its words, and the silence after", async () => {
    const seen: boolean[] = [];
    const stop = subscribeVoiceActivity(() => seen.push(getVoiceActivity().speaking));
    say([{ text: "Night falls.", url: null }], "en");
    await flush();
    expect(getVoiceActivity()).toEqual({ speaking: true, source: "browser" });
    expect(voiceAnalyser()).toBeNull();

    const before = lastVoicePulse();
    spoken[0]!.onboundary?.();
    expect(lastVoicePulse()).toBeGreaterThanOrEqual(before);
    expect(lastVoicePulse()).toBeGreaterThan(0);

    spoken[0]!.onend?.();
    await flush();
    expect(getVoiceActivity().speaking).toBe(false);
    expect(seen).toEqual([true, false]);
    stop();
  });

  it("reports a clip as a clip and stops at once when cut off", async () => {
    say([{ text: "Night falls.", url: "/api/voice/clips/a.wav" }], "en");
    await flush();
    expect(getVoiceActivity()).toEqual({ speaking: true, source: "clip" });
    // Not enabled on this device, so nothing listens to the clip.
    expect(voiceAnalyser()).toBeNull();
    stopVoice();
    expect(getVoiceActivity().speaking).toBe(false);
  });
});

describe("The judge on the big screen", () => {
  it("says who it is and whether it is reading, in the screen's language", async () => {
    render(<JudgeAvatar locale="zh-CN" mood="night" />);
    const judge = screen.getByTestId("tv-judge");
    expect(judge.className).toContain("tv-judge--night");
    expect(judge.textContent).toContain("AI 法官");
    expect(judge.textContent).toContain("待命中");

    say([{ text: "天黑请闭眼。", url: null }], "zh-CN");
    await flush();
    expect(judge.className).toContain("tv-judge--speaking");
    expect(judge.textContent).toContain("正在宣读");
  });
});
