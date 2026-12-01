import type { GeoPlace } from "@domain/types";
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
  return DEMO_OSM_PLACES.filter(
    (p) =>
      p.shortLabel.toLowerCase().includes(q) || p.displayName.toLowerCase().includes(q)
  );
}

export function mockReverseOsmPlace(lat: number, lng: number): GeoPlace {
  let closest: GeoPlace | null = null;
  let closestDistSq = Infinity;
  for (const candidate of DEMO_OSM_PLACES) {
    const dLat = candidate.lat - lat;
    const dLng = candidate.lng - lng;
    const distSq = dLat * dLat + dLng * dLng;
    if (distSq < closestDistSq) {
      closestDistSq = distSq;
      closest = candidate;
    }
  }

  // Within ~0.15 deg (~15 km) reuse a real detailed demo street address; otherwise return clean coordinates
  if (closest && closestDistSq <= 0.15 * 0.15) {
    return {
      shortLabel: closest.displayName,
      displayName: closest.displayName,
      lat,
      lng,
    };
  }

  const coordLabel = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  return {
    shortLabel: coordLabel,
    displayName: coordLabel,
    lat,
    lng,
  };
}
