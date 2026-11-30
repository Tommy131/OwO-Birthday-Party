import type { LocalizedTextMap, SupportedLocale } from "@domain/types";
import deDict from "../../../locales/de.json";
import enDict from "../../../locales/en.json";
import idDict from "../../../locales/id.json";
import zhCnDict from "../../../locales/zh-CN.json";

export const SUPPORTED_LOCALES: ReadonlyArray<{ code: SupportedLocale; nativeLabel: string }> = [
  { code: "zh-CN", nativeLabel: "简体中文" },
  { code: "en", nativeLabel: "English" },
  { code: "de", nativeLabel: "Deutsch" },
  { code: "id", nativeLabel: "Bahasa Indonesia" },
];

const LOCALE_STORAGE_KEY = "owo_party_locale";

type FlatDict = Record<string, string>;

const DICTIONARIES: Record<SupportedLocale, FlatDict> = {
  en: enDict,
  "zh-CN": zhCnDict,
  de: deDict,
  id: idDict,
};

export function normalizeLocaleTag(tag: string | null | undefined): SupportedLocale | null {
  if (!tag) {
    return null;
  }
  const lower = tag.trim().toLowerCase();
  if (lower.startsWith("zh")) {
    return "zh-CN";
  }
  if (lower.startsWith("de")) {
    return "de";
  }
  if (lower.startsWith("id") || lower.startsWith("in")) {
    return "id";
  }
  if (lower.startsWith("en")) {
    return "en";
  }
  return null;
}

export function detectInitialLocale(queryLang?: string | null): SupportedLocale {
  const fromQuery = normalizeLocaleTag(queryLang);
  if (fromQuery) {
    return fromQuery;
  }
  if (typeof window !== "undefined") {
    try {
      const saved = normalizeLocaleTag(window.localStorage.getItem(LOCALE_STORAGE_KEY));
      if (saved) {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    if (typeof navigator !== "undefined") {
      const navLang = normalizeLocaleTag(navigator.language);
      if (navLang) {
        return navLang;
      }
    }
  }
  return "en";
}

export function persistLocale(locale: SupportedLocale): void {
  if (typeof document !== "undefined") {
    document.documentElement.lang = locale;
  }
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // ignore
    }
  }
}

export class Localizer {
  private readonly dicts: Record<SupportedLocale, FlatDict>;

  constructor(customDicts?: Partial<Record<SupportedLocale, FlatDict>>) {
    this.dicts = {
      en: customDicts?.en ?? DICTIONARIES.en,
      "zh-CN": customDicts?.["zh-CN"] ?? DICTIONARIES["zh-CN"],
      de: customDicts?.de ?? DICTIONARIES.de,
      id: customDicts?.id ?? DICTIONARIES.id,
    };
  }

  t(
    locale: SupportedLocale,
    key: string,
    params?: Record<string, string | number>
  ): string {
    const active = this.dicts[locale];
    const fallback = this.dicts.en;
    const raw =
      (active && Object.prototype.hasOwnProperty.call(active, key) ? active[key] : undefined) ??
      (fallback && Object.prototype.hasOwnProperty.call(fallback, key) ? fallback[key] : undefined) ??
      key;

    if (!params) {
      return raw;
    }
    return raw.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => {
      const val = params[name];
      return val !== undefined ? String(val) : `{{${name}}}`;
    });
  }

  pick(map: LocalizedTextMap, locale: SupportedLocale): string {
    return map[locale] || map.en || map["zh-CN"] || map.de || map.id || "";
  }
}

export const defaultLocalizer = new Localizer();
