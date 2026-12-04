import { describe, expect, it } from "vitest";
import { spokenForm } from "../../../server/features/ai-host/domain/spokenForm.js";
import { loadDictionaries, translate } from "../../../server/framework/localeText.js";

describe("Numbers as a voice should read them", () => {
  it.each([
    ["第 2 轮，Anna 正在选词。", "第二轮，Anna 正在选词。"],
    ["第 12 题，请在手机上作答！", "第十二题，请在手机上作答！"],
    ["本轮有 2 人猜中！", "本轮有两人猜中！"],
    ["第 3 / 5 棒：画出来！", "第三棒，共五棒：画出来！"],
    ["第 1 / 2 本画册：看看", "第一本画册，共两本：看看"],
    ["人数达到 6～15 人后开始。", "人数达到六到十五人后开始。"],
    ["不能少于 10 秒。", "不能少于十秒。"],
    ["只剩 1 名好人", "只剩一名好人"],
    ["105 分，2000 人，10001 票", "一百零五分，两千人，一万零一票"],
    ["2026 年 12 月", "二零二六年十二月"],
    ["20:05 开始，完成 50%，3.5 倍", "二十点零五分开始，完成百分之五十，三点五倍"],
  ])("reads Chinese %s", (written, spoken) => {
    // Two thousand is 两千 or 二千; either is natural, the rest must match exactly.
    expect(spokenForm(written, "zh-CN").replace("二千", "两千")).toBe(spoken);
  });

  it.each([
    ["Question 12. Answer on your phone!", "Question twelve. Answer on your phone!"],
    ["Join with 4 to 15 players, 4–15.", "Join with four to fifteen players, four to fifteen."],
    ["Each answer is worth 10 points.", "Each answer is worth ten points."],
    ["the countdown hits 00:00?", "the countdown hits zero?"],
    ["105 votes, 21st birthday", "one hundred and five votes, 21st birthday"],
  ])("reads English %s", (written, spoken) => {
    expect(spokenForm(written, "en")).toBe(spoken);
  });

  it("leaves German and Indonesian alone", () => {
    expect(spokenForm("Runde 2", "de")).toBe("Runde 2");
    expect(spokenForm("Ronde 2", "id")).toBe("Ronde 2");
  });

  it("leaves no digit in any Chinese or English sentence the app can narrate", () => {
    const dictionaries = loadDictionaries();
    const params = { round: 8, number: 4, count: 14, step: 3, total: 15, current: 2, min: 4, max: 15 };
    for (const locale of ["zh-CN", "en"] as const) {
      for (const key of Object.keys(dictionaries[locale])) {
        if (!key.startsWith("games.narrate.") && !key.startsWith("tutorial.")) continue;
        const spoken = spokenForm(translate(dictionaries, locale, key, params), locale);
        expect(spoken, `${locale} ${key}`).not.toMatch(/\d/);
      }
    }
  });
});
