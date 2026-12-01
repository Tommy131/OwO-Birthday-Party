import type { SupportedLocale } from "@domain/types";

/** Dates follow the language chosen in the app, not the browser's. */
export function formatDateTime(locale: SupportedLocale, iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return new Intl.DateTimeFormat(locale, { dateStyle: "full", timeStyle: "short" }).format(date);
}
