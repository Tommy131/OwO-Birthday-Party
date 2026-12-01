import { useCallback, useEffect, useState } from "react";
import type { CakeCountdown } from "@domain/types";
import { apiFetch, apiSend, type ApiErrorBody } from "@app/apiClient";
import type { RoomBus } from "@app/useLiveRoom";

/** The cake-cutting moment shared by every screen of the room. */
export function useCakeCountdown(roomCode: string, bus: RoomBus) {
  const [countdown, setCountdown] = useState<CakeCountdown | null>(null);
  const url = `/api/rooms/${encodeURIComponent(roomCode)}/countdown`;

  const load = useCallback(async () => {
    const res = await apiFetch<CakeCountdown>(url);
    if (res.ok) setCountdown(res.data);
  }, [url]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(
    () =>
      bus.subscribe(({ type, payload }) => {
        if (type === "countdown.updated") {
          setCountdown(payload as unknown as CakeCountdown);
        } else if (type === "room.snapshot") {
          void load();
        }
      }),
    [bus, load]
  );

  return {
    countdown,
    async set(cakeTimeUtc: string | null): Promise<ApiErrorBody | null> {
      const res = await apiSend<CakeCountdown>(url, "PUT", { cakeTimeUtc });
      if (!res.ok) return res.error;
      setCountdown(res.data);
      return null;
    },
  };
}
