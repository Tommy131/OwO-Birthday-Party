import { describe, expect, it } from "vitest";
import { Localizer, normalizeLocaleTag } from "@core/i18n/localizer";

describe("FR-2 Multilingual Localizer & Fallback Chain", () => {
  it("switches across de, en, zh-CN, id and interpolates {{params}}", () => {
    const localizer = new Localizer();
    expect(localizer.t("en", "app.welcome", { host: "Tommy" })).toBe(
      "Welcome to Tommy's Birthday Party!"
    );
    expect(localizer.t("zh-CN", "app.welcome", { host: "Tommy" })).toBe(
      "欢迎来到 Tommy 的生日派对！"
    );
    expect(localizer.t("de", "app.welcome", { host: "Tommy" })).toBe(
      "Willkommen auf Tommys Geburtstagsparty!"
    );
    expect(localizer.t("id", "app.welcome", { host: "Tommy" })).toBe(
      "Selamat datang di Pesta Ulang Tahun Tommy!"
    );
  });

  it("falls back active locale -> en -> key itself when keys are missing", () => {
    const localizer = new Localizer({
      en: { greeting: "Hello {{name}}", onlyEn: "English fallback" },
      de: { greeting: "Hallo {{name}}" },
      "zh-CN": {},
      id: {},
    });

    expect(localizer.t("de", "greeting", { name: "Ada" })).toBe("Hallo Ada");
    expect(localizer.t("de", "onlyEn")).toBe("English fallback");
    expect(localizer.t("de", "missing.unknown.key")).toBe("missing.unknown.key");
  });

  it("normalizes BCP-47 tags cleanly", () => {
    expect(normalizeLocaleTag("de-DE")).toBe("de");
    expect(normalizeLocaleTag("zh-Hans-CN")).toBe("zh-CN");
    expect(normalizeLocaleTag("id-ID")).toBe("id");
    expect(normalizeLocaleTag("en-US")).toBe("en");
    expect(normalizeLocaleTag("fr-FR")).toBeNull();
  });
});
