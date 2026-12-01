/** The viewer's own projection of the room's match, refreshed whenever the server says so. */
import { useCallback, useEffect, useRef, useState } from "react";
import type { GameAction, GameEnvelope, GameKind, GameSlot } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { apiFetch, apiSend, type ApiErrorBody } from "@app/apiClient";
import type { RoomBus } from "@app/useLiveRoom";

export interface GameSessionApi {
  data: GameEnvelope | null;
  error: ApiErrorBody | null;
  busy: boolean;
  refresh(): void;
  dismissError(): void;
  openLobby(kind: GameKind): void;
  joinSeat(slot: GameSlot): void;
  leaveSeat(slot: GameSlot): void;
  removeSeat(slot: GameSlot, userId: string): void;
  start(slot: GameSlot): void;
  setSpeechSeconds(seconds: number): void;
  act(action: GameAction): void;
  advance(slot: GameSlot): void;
  end(slot: GameSlot): void;
  generateReport(locale: SupportedLocale): void;
}

export function useGameSession(
  roomCode: string,
  bus: RoomBus,
  options: { godView?: boolean; audience?: boolean } = {}
): GameSessionApi {
  const [data, setData] = useState<GameEnvelope | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [busy, setBusy] = useState(false);
  const requestRef = useRef(0);

  const base = `/api/rooms/${encodeURIComponent(roomCode)}/game`;
  const query = options.audience ? "?audience=1" : options.godView ? "?godView=1" : "";

  const refresh = useCallback(async () => {
    const request = ++requestRef.current;
    const res = await apiFetch<GameEnvelope>(`${base}${query}`);
    // A slower, older response must not overwrite a newer one.
    if (request !== requestRef.current) return;
    if (res.ok) {
      setData(res.data);
    } else {
      setError(res.error);
    }
  }, [base, query]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(
    () =>
      bus.subscribe((frame) => {
        if (
          frame.type === "game.state.updated" ||
          frame.type === "game.private.sync" ||
          frame.type === "room.snapshot" ||
          frame.type === "room.members.updated" ||
          frame.type === "game.private.wake"
        ) {
          void refresh();
        }
      }),
    [bus, refresh]
  );

  const send = async (
    suffix: string,
    method: "POST" | "DELETE",
    body?: object,
    slot: GameSlot = "main"
  ) => {
    setBusy(true);
    const request = ++requestRef.current;
    const params = new URLSearchParams(query);
    if (slot === "side") params.set("slot", "side");
    const search = params.size > 0 ? `?${params.toString()}` : "";
    const res = await apiSend<GameEnvelope>(`${base}${suffix}${search}`, method, body);
    setBusy(false);
    if (res.ok) {
      setError(null);
      if (request === requestRef.current) setData(res.data);
    } else {
      setError(res.error);
      // The usual cause is that the match moved on; show where it is now.
      void refresh();
    }
  };

  const seqOf = (slot: GameSlot) => (slot === "side" ? data?.side : data?.game)?.seq ?? 0;

  return {
    data,
    error,
    busy,
    refresh: () => void refresh(),
    dismissError: () => setError(null),
    openLobby: (kind) => void send("/lobby", "POST", { kind }),
    joinSeat: (slot) => void send("/seat", "POST", undefined, slot),
    leaveSeat: (slot) => void send("/seat", "DELETE", undefined, slot),
    removeSeat: (slot, userId) =>
      void send(`/seats/${encodeURIComponent(userId)}`, "DELETE", undefined, slot),
    start: (slot) => void send("/start", "POST", undefined, slot),
    setSpeechSeconds: (speechSeconds) => void send("/options", "POST", { speechSeconds }),
    act: (action) => {
      const slot: GameSlot = action.type === "mission_submit" || action.type === "mission_toggle" ? "side" : "main";
      void send("/actions", "POST", { seq: seqOf(slot), action });
    },
    advance: (slot) => void send("/advance", "POST", { seq: seqOf(slot) }, slot),
    end: (slot) => void send("/end", "POST", undefined, slot),
    generateReport: (locale) => void send("/report", "POST", { locale }),
  };
}
