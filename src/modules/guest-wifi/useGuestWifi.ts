import { useCallback, useEffect, useState } from "react";
import type { GuestWifi } from "@domain/guestWifi";
import { apiFetch } from "@app/apiClient";
import type { RoomBus } from "@app/useLiveRoom";

/** Screens outside a room have no socket; they catch up this often. */
const POLL_MS = 5 * 60_000;

/** The guest Wi-Fi picture: a replaced one reaches every screen at once. */
export function useGuestWifi(bus?: RoomBus | undefined) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await apiFetch<GuestWifi>("/api/guest-wifi");
    if (res.ok) setImageUrl(res.data.imageUrl);
  }, []);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), POLL_MS);
    return () => window.clearInterval(id);
  }, [load]);

  useEffect(
    () =>
      bus?.subscribe(({ type, payload }) => {
        if (type === "guestWifi.updated") {
          setImageUrl((payload as unknown as GuestWifi).imageUrl);
        } else if (type === "room.snapshot") {
          void load();
        }
      }),
    [bus, load]
  );

  return { imageUrl, setImageUrl };
}
