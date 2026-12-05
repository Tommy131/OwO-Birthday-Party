/**
 * Which Polaroid is on the big screen: turns by itself, and a new one flies in at once. The guest
 * Wi-Fi picture, when there is one, takes every few turns and fills the screen without photos.
 */
import { useEffect, useRef, useState } from "react";
import type { PhotoWall } from "@modules/photo-wall/usePhotoWall";

const SLIDE_MS = 4500;
/** One turn in this many shows the guest Wi-Fi picture. */
export const WIFI_EVERY = 4;

export function useSlideshow(wall: PhotoWall, playing: boolean, hasWifi = false) {
  const [slideId, setSlideId] = useState<string | null>(null);
  const [flyingId, setFlyingId] = useState<string | null>(null);
  const [turn, setTurn] = useState(0);
  const [wifiTurn, setWifiTurn] = useState(false);
  const knownRef = useRef<Set<string> | null>(null);
  const { photos, loading } = wall;

  useEffect(() => {
    if (loading) {
      knownRef.current = null;
      return;
    }
    const known = knownRef.current;
    if (known) {
      const fresh = photos.find((p) => !known.has(p.id));
      if (fresh) {
        setSlideId(fresh.id);
        setFlyingId(fresh.id);
        setWifiTurn(false);
      }
    }
    knownRef.current = new Set(photos.map((p) => p.id));
  }, [photos, loading]);

  const index = Math.max(
    0,
    photos.findIndex((p) => p.id === slideId)
  );
  const current = photos[index] ?? null;
  const next = () => {
    const nextTurn = turn + 1;
    setTurn(nextTurn);
    setFlyingId(null);
    if (hasWifi && !wifiTurn && nextTurn % WIFI_EVERY === 0) {
      setWifiTurn(true);
      return;
    }
    setWifiTurn(false);
    setSlideId(photos[(index + 1) % Math.max(1, photos.length)]?.id ?? null);
  };
  const nextRef = useRef(next);
  nextRef.current = next;

  const slides = photos.length + (hasWifi ? 1 : 0);
  useEffect(() => {
    if (!playing || slides < 2) return;
    const id = window.setTimeout(() => nextRef.current(), SLIDE_MS);
    return () => window.clearTimeout(id);
  }, [playing, slides, turn]);

  const wifi = hasWifi && (wifiTurn || photos.length === 0);
  return {
    current,
    /** The guest Wi-Fi picture has this turn, or there are no photos yet. */
    wifi,
    flying: !wifi && Boolean(current) && flyingId === current?.id,
    next,
  };
}
