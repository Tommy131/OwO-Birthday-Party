/** The same flat locale files the client ships, for text the server has to write out itself. */
import fs from "node:fs";
import path from "node:path";
import type { SupportedLocale } from "../features/auth/domain/types.js";

export type Dictionaries = Record<SupportedLocale, Record<string, string>>;

const LOCALES: readonly SupportedLocale[] = ["en", "zh-CN", "de", "id"];

export function loadDictionaries(dir = path.resolve(process.cwd(), "locales")): Dictionaries {
  return Object.fromEntries(
    LOCALES.map((locale) => [
      locale,
      JSON.parse(fs.readFileSync(path.join(dir, `${locale}.json`), "utf8")) as Record<string, string>,
    ])
  ) as Dictionaries;
}

/** Same rules as the client localizer: fall back to English, keep unknown placeholders. */
export function translate(
  dictionaries: Dictionaries,
  locale: SupportedLocale,
  key: string,
  params?: Record<string, string | number>
): string {
  const raw = dictionaries[locale][key] ?? dictionaries.en[key] ?? key;
  return raw.replace(/\{\{(\w+)\}\}/g, (match, name: string) => {
    const value = params?.[name];
    return value === undefined ? match : String(value);
  });
}
