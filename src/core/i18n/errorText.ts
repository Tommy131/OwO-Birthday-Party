import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "./localizer";

/** Server errors carry a locale key; the English `message` is for logs, never for guests. */
export function errorText(locale: SupportedLocale, error: { messageKey: string }): string {
  const text = defaultLocalizer.t(locale, error.messageKey);
  return text === error.messageKey ? defaultLocalizer.t(locale, "common.errorGeneric") : text;
}
