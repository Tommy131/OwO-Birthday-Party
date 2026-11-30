import type { Result } from "../../../framework/result.js";
import type { SupportedLocale } from "../../auth/domain/types.js";

export interface GeoPlace {
  displayName: string;
  lat: number;
  lng: number;
  shortLabel: string;
}

export interface GeocodingPort {
  search(query: string, locale: SupportedLocale): Promise<Result<GeoPlace[]>>;
  reverse(lat: number, lng: number, locale: SupportedLocale): Promise<Result<GeoPlace | null>>;
}
