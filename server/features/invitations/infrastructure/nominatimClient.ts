import type { Logger } from "../../../framework/logger.js";
import { appError, err, ok, type Result } from "../../../framework/result.js";
import type { SupportedLocale } from "../../auth/domain/types.js";
import { formatAddress, type StructuredAddress } from "../domain/addressFormat.js";
import type { GeoPlace, GeocodingPort } from "../domain/geocoding.js";

interface NominatimAddress {
  road?: string;
  pedestrian?: string;
  footway?: string;
  house_number?: string;
  postcode?: string;
  country_code?: string;
  city?: string;
  town?: string;
  village?: string;
  municipality?: string;
  county?: string;
  state?: string;
  country?: string;
}

interface NominatimSearchItem {
  display_name?: string;
  lat?: string;
  lon?: string;
  name?: string;
  address?: NominatimAddress;
}

function cityOf(address: NominatimAddress | undefined): string {
  return (
    address?.city ??
    address?.town ??
    address?.village ??
    address?.municipality ??
    address?.county ??
    address?.state ??
    ""
  );
}

function structuredOf(
  item: { name?: string | undefined; address?: NominatimAddress | undefined }
): StructuredAddress {
  const a = item.address;
  return {
    name: item.name,
    road: a?.road ?? a?.pedestrian ?? a?.footway,
    houseNumber: a?.house_number,
    postcode: a?.postcode,
    city: cityOf(a),
    state: a?.state,
    country: a?.country,
    countryCode: a?.country_code,
  };
}

interface NominatimReverseItem {
  display_name?: string;
  lat?: string;
  lon?: string;
  name?: string;
  address?: NominatimAddress;
}

function toAcceptLanguage(locale: SupportedLocale): string {
  switch (locale) {
    case "zh-CN":
      return "zh-CN,zh;q=0.9,en;q=0.5";
    case "de":
      return "de,en;q=0.5";
    case "id":
      return "id,en;q=0.5";
    default:
      return "en";
  }
}

export class NominatimGeocodingClient implements GeocodingPort {
  private readonly baseUrl = "https://nominatim.openstreetmap.org";
  /** The public server allows one request per second. */
  private nextSlotAt = 0;

  constructor(private readonly logger: Logger) {}

  private async waitForSlot(): Promise<void> {
    const now = Date.now();
    const at = Math.max(now, this.nextSlotAt);
    this.nextSlotAt = at + 1100;
    if (at > now) await new Promise((resolve) => setTimeout(resolve, at - now));
  }

  async search(query: string, locale: SupportedLocale): Promise<Result<GeoPlace[]>> {
    const q = query.trim();
    if (q.length < 2) {
      return ok([]);
    }
    try {
      const url = new URL(`${this.baseUrl}/search`);
      url.searchParams.set("q", q);
      url.searchParams.set("format", "jsonv2");
      url.searchParams.set("limit", "6");
      url.searchParams.set("addressdetails", "1");
      url.searchParams.set("accept-language", toAcceptLanguage(locale));

      await this.waitForSlot();
      const res = await fetch(url.toString(), {
        headers: {
          "User-Agent": "OwO-Birthday-Party/0.1 (OpenStreetMap Nominatim Client)",
          "Accept-Language": toAcceptLanguage(locale),
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) {
        return err(
          appError("BAD_REQUEST", "invitations.geoUnavailable", `OSM search HTTP ${res.status}`, 502)
        );
      }
      const items = (await res.json()) as NominatimSearchItem[];
      const places: GeoPlace[] = [];
      for (const item of items) {
        const lat = Number(item.lat);
        const lng = Number(item.lon);
        if (!item.display_name || !Number.isFinite(lat) || !Number.isFinite(lng)) {
          continue;
        }
        places.push({
          displayName: item.display_name,
          shortLabel: item.name || item.display_name.split(",")[0] || item.display_name,
          formatted:
            formatAddress(structuredOf(item), locale) ||
            item.display_name,
          city: cityOf(item.address),
          lat,
          lng,
        });
      }
      return ok(places);
    } catch (error) {
      this.logger.warn("OpenStreetMap search failed", {
        reason: error instanceof Error ? error.message : String(error),
      });
      return err(
        appError(
          "INTERNAL_ERROR",
          "invitations.geoUnavailable",
          "OpenStreetMap geocoding service unreachable",
          502
        )
      );
    }
  }

  async reverse(lat: number, lng: number, locale: SupportedLocale): Promise<Result<GeoPlace | null>> {
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return err(
        appError("VALIDATION_ERROR", "invitations.invalidCoordinates", "Invalid coordinates", 400)
      );
    }
    try {
      const url = new URL(`${this.baseUrl}/reverse`);
      url.searchParams.set("lat", String(lat));
      url.searchParams.set("lon", String(lng));
      url.searchParams.set("format", "jsonv2");
      url.searchParams.set("addressdetails", "1");
      url.searchParams.set("accept-language", toAcceptLanguage(locale));

      await this.waitForSlot();
      const res = await fetch(url.toString(), {
        headers: {
          "User-Agent": "OwO-Birthday-Party/0.1 (OpenStreetMap Nominatim Client)",
          "Accept-Language": toAcceptLanguage(locale),
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) {
        return err(
          appError("BAD_REQUEST", "invitations.geoUnavailable", `OSM reverse HTTP ${res.status}`, 502)
        );
      }
      const item = (await res.json()) as NominatimReverseItem;
      if (!item.display_name) {
        return ok(null);
      }
      const formatted = formatAddress(structuredOf(item), locale) || item.display_name;

      return ok({
        displayName: item.display_name,
        shortLabel: formatted,
        formatted,
        city: cityOf(item.address),
        lat: Number(item.lat ?? lat),
        lng: Number(item.lon ?? lng),
      });
    } catch (error) {
      this.logger.warn("OpenStreetMap reverse geocoding failed", {
        reason: error instanceof Error ? error.message : String(error),
      });
      return err(
        appError(
          "INTERNAL_ERROR",
          "invitations.geoUnavailable",
          "OpenStreetMap reverse geocoding unreachable",
          502
        )
      );
    }
  }
}
