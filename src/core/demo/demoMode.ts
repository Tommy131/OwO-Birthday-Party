import type { GeoPlace, SupportedLocale } from "@domain/types";
import { DEMO_OSM_PLACES } from "./mockData";

export function isDemoModeRequested(): boolean {
  if (import.meta.env.VITE_DEMO_MODE === "true") {
    return true;
  }
  if (typeof window !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    if (params.get("demo") === "1" || params.get("demo") === "true") {
      return true;
    }
  }
  return false;
}

export function mockSearchOsmPlaces(query: string): GeoPlace[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    return [];
  }
  const matched = DEMO_OSM_PLACES.filter(
    (p) =>
      p.shortLabel.toLowerCase().includes(q) || p.displayName.toLowerCase().includes(q)
  );
  if (matched.length > 0) {
    return matched;
  }
  return [
    {
      shortLabel: `${query.trim()} (Demo Pin)`,
      displayName: `${query.trim()}, City Center (Demo OpenStreetMap Match)`,
      lat: 48.137154,
      lng: 11.576124,
    },
  ];
}

export function mockReverseOsmPlace(
  lat: number,
  lng: number,
  locale: SupportedLocale
): GeoPlace {
  const prefix: Record<SupportedLocale, string> = {
    en: "Pinned Party Spot",
    "zh-CN": "地图选定聚会点",
    de: "Ausgewählter Party-Ort",
    id: "Titik Lokasi Pesta",
  };
  return {
    shortLabel: `${prefix[locale]} (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
    displayName: `${prefix[locale]} · Lat ${lat.toFixed(5)}, Lng ${lng.toFixed(5)} (OpenStreetMap Demo)`,
    lat,
    lng,
  };
}
