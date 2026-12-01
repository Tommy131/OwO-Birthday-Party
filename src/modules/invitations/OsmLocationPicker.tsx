import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import type { GeoPlace, SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { mockReverseOsmPlace, mockSearchOsmPlaces } from "@core/demo/demoMode";
import { apiFetch } from "@app/apiClient";

export interface SelectedLocationValue {
  location: string;
  lat: number | null;
  lng: number | null;
  displayName: string | null;
}

interface OsmLocationPickerProps {
  locale: SupportedLocale;
  value: SelectedLocationValue;
  onChange: (next: SelectedLocationValue) => void;
  demoMode?: boolean | undefined;
}

function toNominatimAcceptLang(locale: SupportedLocale): string {
  switch (locale) {
    case "zh-CN":
      return "zh-CN,zh,en";
    case "de":
      return "de,en";
    case "id":
      return "id,en";
    default:
      return "en";
  }
}

async function fetchBrowserOsmReverse(
  lat: number,
  lng: number,
  locale: SupportedLocale
): Promise<GeoPlace | null> {
  try {
    const url = new URL("https://nominatim.openstreetmap.org/reverse");
    url.searchParams.set("lat", String(lat));
    url.searchParams.set("lon", String(lng));
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("accept-language", toNominatimAcceptLang(locale));

    const res = await fetch(url.toString(), {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      return null;
    }
    const data = (await res.json()) as { display_name?: string; lat?: string; lon?: string };
    if (!data.display_name) {
      return null;
    }
    return {
      displayName: data.display_name,
      shortLabel: data.display_name,
      lat: Number(data.lat ?? lat),
      lng: Number(data.lon ?? lng),
    };
  } catch {
    return null;
  }
}

async function fetchBrowserOsmSearch(
  query: string,
  locale: SupportedLocale
): Promise<GeoPlace[] | null> {
  try {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("q", query);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("limit", "5");
    url.searchParams.set("accept-language", toNominatimAcceptLang(locale));

    const res = await fetch(url.toString(), {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      return null;
    }
    const items = (await res.json()) as Array<{
      display_name?: string;
      lat?: string;
      lon?: string;
    }>;
    return items
      .filter((item): item is { display_name: string; lat: string; lon: string } =>
        Boolean(item.display_name && item.lat && item.lon)
      )
      .map((item) => ({
        displayName: item.display_name,
        shortLabel: item.display_name,
        lat: Number(item.lat),
        lng: Number(item.lon),
      }));
  } catch {
    return null;
  }
}

function createPinIcon(): L.DivIcon {
  return L.divIcon({
    className: "party-osm-pin",
    iconSize: [28, 36],
    iconAnchor: [14, 36],
    html: `<svg width="28" height="36" viewBox="0 0 28 36" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M14 0C6.268 0 0 6.268 0 14C0 24.5 14 36 14 36C14 36 28 24.5 28 14C28 6.268 21.732 0 14 0Z" fill="currentColor"/>
      <circle cx="14" cy="14" r="5.5" fill="white"/>
    </svg>`,
  });
}

export function OsmLocationPicker({
  locale,
  value,
  onChange,
  demoMode = false,
}: OsmLocationPickerProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const latestValueRef = useRef(value);
  const latestOnChangeRef = useRef(onChange);
  const latestLocaleRef = useRef(locale);
  const latestDemoRef = useRef(demoMode);
  const suppressSearchRef = useRef(false);

  const [suggestions, setSuggestions] = useState<GeoPlace[]>([]);
  const [searching, setSearching] = useState(false);
  const [geoWarning, setGeoWarning] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  latestValueRef.current = value;
  latestOnChangeRef.current = onChange;
  latestLocaleRef.current = locale;
  latestDemoRef.current = demoMode;

  const placeMarker = (lat: number, lng: number, pan = true) => {
    const map = mapRef.current;
    if (!map) {
      return;
    }
    if (!markerRef.current) {
      markerRef.current = L.marker([lat, lng], { icon: createPinIcon() }).addTo(map);
    } else {
      markerRef.current.setLatLng([lat, lng]);
    }
    if (pan) {
      map.setView([lat, lng], Math.max(map.getZoom(), 15));
    }
  };

  const reverseLookup = async (lat: number, lng: number) => {
    setGeoWarning(null);
    if (latestDemoRef.current) {
      setSearching(true);
      const livePlace = await fetchBrowserOsmReverse(lat, lng, latestLocaleRef.current);
      setSearching(false);
      const place = livePlace ?? mockReverseOsmPlace(lat, lng);
      suppressSearchRef.current = true;
      latestOnChangeRef.current({
        location: place.displayName || place.shortLabel,
        lat: place.lat,
        lng: place.lng,
        displayName: place.displayName,
      });
      return;
    }
    const res = await apiFetch<{ place: GeoPlace | null }>(
      `/api/invitations/geo/reverse?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}&lang=${encodeURIComponent(latestLocaleRef.current)}`
    );
    if (!res.ok) {
      setGeoWarning(defaultLocalizer.t(latestLocaleRef.current, "hostInvite.geoError", { reason: res.error.message }));
      latestOnChangeRef.current({
        location:
          latestValueRef.current.location ||
          `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        lat,
        lng,
        displayName: latestValueRef.current.displayName,
      });
      return;
    }
    if (res.data.place) {
      suppressSearchRef.current = true;
      latestOnChangeRef.current({
        location: res.data.place.displayName || res.data.place.shortLabel,
        lat: res.data.place.lat,
        lng: res.data.place.lng,
        displayName: res.data.place.displayName,
      });
    } else {
      suppressSearchRef.current = true;
      latestOnChangeRef.current({
        location: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        lat,
        lng,
        displayName: null,
      });
    }
  };

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) {
      return;
    }
    const initLat = value.lat ?? 48.137154;
    const initLng = value.lng ?? 11.576124;
    const map = L.map(mapContainerRef.current).setView([initLat, initLng], value.lat ? 15 : 12);

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    if (value.lat !== null && value.lng !== null) {
      markerRef.current = L.marker([value.lat, value.lng], { icon: createPinIcon() }).addTo(map);
    }

    map.on("click", (evt: L.LeafletMouseEvent) => {
      const clickedLat = Number(evt.latlng.lat.toFixed(6));
      const clickedLng = Number(evt.latlng.lng.toFixed(6));
      placeMarker(clickedLat, clickedLng, false);
      setSuggestions([]);
      void reverseLookup(clickedLat, clickedLng);
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  // Debounced fuzzy autocomplete search against backend Nominatim proxy
  useEffect(() => {
    if (suppressSearchRef.current) {
      suppressSearchRef.current = false;
      return;
    }
    const q = value.location.trim();
    if (q.length < 2) {
      setSuggestions([]);
      return;
    }
    const timer = window.setTimeout(() => {
      if (demoMode) {
        setSearching(true);
        void fetchBrowserOsmSearch(q, locale).then((livePlaces) => {
          setSearching(false);
          setSuggestions(
            livePlaces && livePlaces.length > 0 ? livePlaces : mockSearchOsmPlaces(q)
          );
        });
        return;
      }
      setSearching(true);
      setGeoWarning(null);
      void apiFetch<{ places: GeoPlace[] }>(
        `/api/invitations/geo/search?q=${encodeURIComponent(q)}&lang=${encodeURIComponent(locale)}`
      ).then((res) => {
        setSearching(false);
        if (!res.ok) {
          setGeoWarning(defaultLocalizer.t(locale, "hostInvite.geoError", { reason: res.error.message }));
          return;
        }
        setSuggestions(res.data.places);
      });
    }, 450);

    return () => window.clearTimeout(timer);
  }, [value.location, locale, demoMode]);

  const handleSelectPlace = (place: GeoPlace) => {
    suppressSearchRef.current = true;
    setSuggestions([]);
    setGeoWarning(null);
    placeMarker(place.lat, place.lng, true);
    onChange({
      location: place.displayName || place.shortLabel,
      lat: place.lat,
      lng: place.lng,
      displayName: place.displayName,
    });
  };

  const handleUseCurrentLocation = () => {
    setGeoWarning(null);
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoWarning(defaultLocalizer.t(locale, "hostInvite.geoPermissionDenied"));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        placeMarker(lat, lng, true);
        void reverseLookup(lat, lng);
      },
      () => {
        setLocating(false);
        setGeoWarning(defaultLocalizer.t(locale, "hostInvite.geoPermissionDenied"));
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  return (
    <div className="party-field" style={{ gridColumn: "1 / -1" }}>
      <label htmlFor="invite-location" className="party-label">
        {defaultLocalizer.t(locale, "hostInvite.locationLabel")}
      </label>

      <div className="party-row">
        <input
          id="invite-location"
          type="text"
          className="party-input"
          style={{ flex: "1 1 240px" }}
          required
          placeholder={defaultLocalizer.t(locale, "hostInvite.locationPlaceholder")}
          value={value.location}
          onChange={(e) =>
            onChange({
              ...value,
              location: e.target.value,
              displayName: null,
            })
          }
        />
        <button
          type="button"
          className="party-btn"
          disabled={locating}
          onClick={handleUseCurrentLocation}
        >
          {locating
            ? defaultLocalizer.t(locale, "common.loading")
            : defaultLocalizer.t(locale, "hostInvite.useCurrentLocation")}
        </button>
      </div>

      {searching ? (
        <p className="party-muted" role="status">
          {defaultLocalizer.t(locale, "hostInvite.searchingGeo")}
        </p>
      ) : null}

      {suggestions.length > 0 ? (
        <ul className="party-osm-suggestions" aria-label="OpenStreetMap suggestions">
          {suggestions.map((place, idx) => (
            <li key={`${place.lat}-${place.lng}-${idx}`}>
              <button
                type="button"
                className="party-osm-suggestion-btn"
                onClick={() => handleSelectPlace(place)}
              >
                {place.displayName}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {geoWarning ? (
        <p className="party-banner party-banner--error" role="alert">
          {geoWarning}
        </p>
      ) : null}

      <p className="party-muted">{defaultLocalizer.t(locale, "hostInvite.mapHint")}</p>
      <div ref={mapContainerRef} className="party-osm-map" />

      {value.lat !== null && value.lng !== null ? (
        <p className="party-muted party-mono" role="status">
          {defaultLocalizer.t(locale, "hostInvite.coordinatesPicked", {
            lat: value.lat.toFixed(5),
            lng: value.lng.toFixed(5),
          })}
        </p>
      ) : null}
    </div>
  );
}

interface OsmLocationPreviewProps {
  lat: number;
  lng: number;
  label: string;
  locale: SupportedLocale;
}

export function OsmLocationPreview({ lat, lng, label, locale }: OsmLocationPreviewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!containerRef.current) {
      return;
    }
    const map = L.map(containerRef.current).setView([lat, lng], 15);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);
    L.marker([lat, lng], { icon: createPinIcon() }).addTo(map).bindPopup(label);
    return () => {
      map.remove();
    };
  }, [lat, lng, label]);

  const osmUrl = `https://www.openstreetmap.org/?mlat=${encodeURIComponent(String(lat))}&mlon=${encodeURIComponent(String(lng))}#map=16/${encodeURIComponent(String(lat))}/${encodeURIComponent(String(lng))}`;

  return (
    <div className="party-field">
      <div ref={containerRef} className="party-osm-map" />
      <div className="party-row">
        <a href={osmUrl} target="_blank" rel="noreferrer" className="party-btn">
          {defaultLocalizer.t(locale, "invite.openOsm")}
        </a>
      </div>
    </div>
  );
}
