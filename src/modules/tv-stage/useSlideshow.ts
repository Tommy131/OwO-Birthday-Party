/** Which Polaroid is on the big screen: turns by itself, and a new one flies in at once. */
import { useEffect, useRef, useState } from "react";
import type { PhotoWall } from "@modules/photo-wall/usePhotoWall";

const SLIDE_MS = 4500;

export function useSlideshow(wall: PhotoWall, playing: boolean) {
  const [slideId, setSlideId] = useState<string | null>(null);
  const [flyingId, setFlyingId] = useState<string | null>(null);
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
    setFlyingId(null);
    setSlideId(photos[(index + 1) % Math.max(1, photos.length)]?.id ?? null);
  };
  const nextRef = useRef(next);
  nextRef.current = next;

  useEffect(() => {
    if (!playing || photos.length < 2) return;
    const id = window.setTimeout(() => nextRef.current(), SLIDE_MS);
    return () => window.clearTimeout(id);
  }, [playing, photos.length, slideId]);

  return { current, flying: Boolean(current) && flyingId === current?.id, next };
}
