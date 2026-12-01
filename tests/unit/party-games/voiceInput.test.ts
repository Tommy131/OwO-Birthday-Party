import { describe, expect, it } from "vitest";
import {
  isVoiceLocaleSupported,
  voiceLangForLocale,
} from "../../../src/modules/party-games/components/useVoiceInput.js";

describe("Voice input locale support", () => {
  it("supports zh-CN, en, and de, while leaving id unsupported", () => {
    expect(voiceLangForLocale("zh-CN")).toBe("zh-CN");
    expect(voiceLangForLocale("en")).toBe("en-US");
    expect(voiceLangForLocale("de")).toBe("de-DE");
    expect(voiceLangForLocale("id")).toBeNull();

    expect(isVoiceLocaleSupported("zh-CN")).toBe(true);
    expect(isVoiceLocaleSupported("en")).toBe(true);
    expect(isVoiceLocaleSupported("de")).toBe(true);
    expect(isVoiceLocaleSupported("id")).toBe(false);
  });
});
