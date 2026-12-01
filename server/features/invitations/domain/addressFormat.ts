/**
 * Writes a street address the way the country it is in writes it, in the reader's language.
 * Germany, Austria and Switzerland: "Musterstraße 1, 85049 Ingolstadt, Bayern".
 */
import type { SupportedLocale } from "../../auth/domain/types.js";

export interface StructuredAddress {
  /** A named place such as a venue; ignored when it only repeats the street. */
  name?: string | undefined;
  road?: string | undefined;
  houseNumber?: string | undefined;
  postcode?: string | undefined;
  city?: string | undefined;
  state?: string | undefined;
  country?: string | undefined;
  /** Lower-case ISO 3166-1 alpha-2. */
  countryCode?: string | undefined;
}

/** Countries that write "12 Main Street" and put the postcode after the state. */
const NUMBER_FIRST = new Set(["us", "ca", "gb", "ie", "au", "nz", "fr"]);
const POSTCODE_AFTER_STATE = new Set(["us", "ca", "au"]);

/** Where each language is the home language, so the country name would only be noise. */
const HOME_COUNTRY: Record<SupportedLocale, string | null> = {
  de: "de",
  id: "id",
  "zh-CN": "cn",
  en: null,
};

const clean = (value: string | undefined): string => (value ?? "").trim();

export function formatAddress(address: StructuredAddress, locale: SupportedLocale): string {
  const code = clean(address.countryCode).toLowerCase();
  const road = clean(address.road);
  const number = clean(address.houseNumber);
  const street = NUMBER_FIRST.has(code)
    ? [number, road].filter(Boolean).join(" ")
    : [road, number].filter(Boolean).join(" ");
  const name = clean(address.name);
  const postcode = clean(address.postcode);
  const city = clean(address.city);
  const rawState = clean(address.state);
  // A city that is its own state (Berlin, Hamburg) is named once.
  const state = rawState.toLowerCase() === city.toLowerCase() ? "" : rawState;

  const parts: string[] = [];
  if (name && name.toLowerCase() !== road.toLowerCase()) parts.push(name);
  if (street) parts.push(street);
  if (POSTCODE_AFTER_STATE.has(code)) {
    parts.push(city, [state, postcode].filter(Boolean).join(" "));
  } else {
    parts.push([postcode, city].filter(Boolean).join(" "), state);
  }
  if (code !== HOME_COUNTRY[locale]) parts.push(clean(address.country));

  // Anything that would still appear twice, such as a repeated country, is dropped.
  const seen = new Set<string>();
  return parts
    .filter((part) => {
      const key = part.toLowerCase();
      if (!part || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .join(", ");
}
