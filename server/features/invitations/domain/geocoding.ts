import type { Result } from "../../../framework/result.js";
import type { SupportedLocale } from "../../auth/domain/types.js";

export interface GeoPlace {
  displayName: string;
  lat: number;
  lng: number;
  shortLabel: string;
  /** The address in the local order of its country, in the requested language. */
  formatted: string;
  /** City-level name, safe to show before sign-in. Empty if the map does not know it. */
  city: string;
}

export interface GeocodingPort {
  search(query: string, locale: SupportedLocale): Promise<Result<GeoPlace[]>>;
  reverse(lat: number, lng: number, locale: SupportedLocale): Promise<Result<GeoPlace | null>>;
}
