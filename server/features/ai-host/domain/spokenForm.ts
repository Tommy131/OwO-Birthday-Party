/**
 * The text as a voice should read it. CosyVoice garbles Arabic digits, so Chinese and English
 * sentences are given their numbers as words. German goes to Piper, which reads digits itself.
 * Pure; what players see on screen is never changed.
 */
import type { SupportedLocale } from "../../auth/domain/types.js";

const ZH_DIGITS = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"] as const;
const ZH_PLACES = ["", "十", "百", "千"] as const;

const EN_ONES = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen",
  "nineteen",
] as const;
const EN_TENS = [
  "", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety",
] as const;

/** Longer runs are codes or phone numbers and are read digit by digit. */
const MAX_CARDINAL_DIGITS = 8;

const zhByDigit = (digits: string): string => [...digits].map((d) => ZH_DIGITS[Number(d)]).join("");

/** 0–9999. */
function zhGroup(value: number): string {
  let out = "";
  let gap = false;
  for (let place = 3; place >= 0; place -= 1) {
    const digit = Math.floor(value / 10 ** place) % 10;
    if (digit === 0) {
      gap = out !== "";
      continue;
    }
    out += `${gap ? "零" : ""}${ZH_DIGITS[digit]}${ZH_PLACES[place]}`;
    gap = false;
  }
  return out;
}

function zhNumber(digits: string): string {
  if (digits.length > MAX_CARDINAL_DIGITS || (digits.length > 1 && digits.startsWith("0"))) {
    return zhByDigit(digits);
  }
  const value = Number(digits);
  if (value === 0) return "零";
  const high = Math.floor(value / 10_000);
  const low = value % 10_000;
  const joined =
    high === 0 ? zhGroup(low) : `${zhGroup(high)}万${low > 0 && low < 1000 ? "零" : ""}${zhGroup(low)}`;
  // 10–19 are 十, 十一 … not 一十.
  return joined.replace(/^一十/, "十");
}

function enNumber(digits: string): string {
  if (digits.length > MAX_CARDINAL_DIGITS || (digits.length > 1 && digits.startsWith("0"))) {
    return [...digits].map((d) => EN_ONES[Number(d)]).join(" ");
  }
  const say = (value: number): string => {
    if (value < 20) return EN_ONES[value]!;
    if (value < 100) {
      return `${EN_TENS[Math.floor(value / 10)]}${value % 10 ? `-${EN_ONES[value % 10]}` : ""}`;
    }
    if (value < 1000) {
      const rest = value % 100;
      return `${EN_ONES[Math.floor(value / 100)]} hundred${rest ? ` and ${say(rest)}` : ""}`;
    }
    const [unit, name] = value < 1_000_000 ? [1000, "thousand"] : [1_000_000, "million"];
    const rest = value % unit;
    return `${say(Math.floor(value / unit))} ${name}${rest ? ` ${say(rest)}` : ""}`;
  };
  return say(Number(digits));
}

function chinese(text: string): string {
  return (
    text
      // "第 3 / 5 棒" is "the third of five", not a fraction.
      .replace(
        /第\s*(\d+)\s*\/\s*(\d+)\s*([棒步本题轮])(画册)?/g,
        (_all, at: string, of: string, unit: string, noun: string | undefined) =>
          `第${zhNumber(at)}${unit}${noun ?? ""}，共${of === "2" ? "两" : zhNumber(of)}${unit}`
      )
      .replace(/(\d+)\s*[～~–—-]\s*(?=\d)/g, "$1到")
      .replace(/(\d{1,2}):(\d{2})/g, (_all, hour: string, minute: string) => {
        const hours = Number(hour) === 2 ? "两" : zhNumber(String(Number(hour)));
        const minutes = Number(minute);
        if (minutes === 0) return `${hours}点`;
        return `${hours}点${minutes < 10 ? "零" : ""}${zhNumber(String(minutes))}分`;
      })
      .replace(/(\d+(?:\.\d+)?)\s*[%％]/g, "百分之$1")
      .replace(/(\d{4})(?=\s*年)/g, (year: string) => zhByDigit(year))
      .replace(
        /(\d+)\.(\d+)/g,
        (_all, whole: string, part: string) => `${zhNumber(whole)}点${zhByDigit(part)}`
      )
      // Two of something is 两, but the second (第二) stays 二.
      .replace(/(?<![\d第])(?<!第\s)2(?=\s*[位个人名条张局天轮题次本棒步分秒])/g, "两")
      .replace(/\d+/g, (digits) => zhNumber(digits))
      // A space left between Chinese characters is heard as a pause.
      .replace(/(?<=\p{Script=Han})\s+(?=\p{Script=Han})/gu, "")
  );
}

function english(text: string): string {
  return text
    .replace(/(\d+)\s*[～~–—]\s*(?=\d)/g, "$1 to ")
    .replace(/(\d{1,2}):(\d{2})/g, (_all, hour: string, minute: string) => {
      const hours = enNumber(String(Number(hour)));
      const minutes = Number(minute);
      if (minutes === 0) return Number(hour) === 0 ? hours : `${hours} o'clock`;
      return `${hours} ${minutes < 10 ? "oh " : ""}${enNumber(String(minutes))}`;
    })
    .replace(/(\d+(?:\.\d+)?)\s*%/g, "$1 percent")
    .replace(
      /(\d+)\.(\d+)/g,
      (_all, whole: string, part: string) =>
        `${enNumber(whole)} point ${[...part].map((d) => EN_ONES[Number(d)]).join(" ")}`
    )
    // Ordinals such as "1st" are left to the voice.
    .replace(/\d+(?!\d|st|nd|rd|th)/g, (digits) => enNumber(digits));
}

export function spokenForm(text: string, locale: SupportedLocale): string {
  if (locale === "zh-CN") return chinese(text);
  if (locale === "en") return english(text);
  return text;
}
