import { useCallback, useEffect, useState } from "react";
import type { CakeCountdown } from "@domain/types";
import { apiFetch, apiSend, type ApiErrorBody } from "@app/apiClient";
import type { RoomBus } from "@app/useLiveRoom";

/** Screens outside a room have no socket; they catch up this often. */
const POLL_MS = 60_000;

/** The party's cake-cutting moment, set by the host and shared with every screen. */
export function useCakeTime(bus?: RoomBus | undefined) {
  const [cakeTimeUtc, setCakeTimeUtc] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await apiFetch<CakeCountdown>("/api/countdown");
    if (res.ok) setCakeTimeUtc(res.data.cakeTimeUtc);
  }, []);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), POLL_MS);
    return () => window.clearInterval(id);
  }, [load]);

  useEffect(
    () =>
      bus?.subscribe(({ type, payload }) => {
        if (type === "countdown.updated") {
          setCakeTimeUtc((payload as unknown as CakeCountdown).cakeTimeUtc);
        } else if (type === "room.snapshot") {
          void load();
        }
      }),
    [bus, load]
  );

  return {
    cakeTimeUtc,
    async set(next: string | null): Promise<ApiErrorBody | null> {
      const res = await apiSend<CakeCountdown>("/api/countdown", "PUT", { cakeTimeUtc: next });
      if (!res.ok) return res.error;
      setCakeTimeUtc(res.data.cakeTimeUtc);
      return null;
    },
  };
}

export type CakeTime = ReturnType<typeof useCakeTime>;
