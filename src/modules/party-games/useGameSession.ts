/** The viewer's own projection of the room's match, refreshed whenever the server says so. */
import { useCallback, useEffect, useRef, useState } from "react";
import type { GameAction, GameEnvelope, GameKind } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { apiFetch, apiSend, type ApiErrorBody } from "@app/apiClient";
import type { RoomBus } from "@app/useLiveRoom";

export interface GameSessionApi {
  data: GameEnvelope | null;
  error: ApiErrorBody | null;
  busy: boolean;
  /** Increments each time the server asks this player to act. */
  wakeSignal: number;
  refresh(): void;
  dismissError(): void;
  openLobby(kind: GameKind): void;
  joinSeat(): void;
  leaveSeat(): void;
  removeSeat(userId: string): void;
  start(): void;
  act(action: GameAction): void;
  advance(): void;
  end(): void;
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
  const [wakeSignal, setWakeSignal] = useState(0);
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
          frame.type === "room.members.updated"
        ) {
          void refresh();
        } else if (frame.type === "game.private.wake" && frame.channel === "private") {
          setWakeSignal((n) => n + 1);
          void refresh();
        }
      }),
    [bus, refresh]
  );

  const send = async (suffix: string, method: "POST" | "DELETE", body?: object) => {
    setBusy(true);
    const request = ++requestRef.current;
    const res = await apiSend<GameEnvelope>(`${base}${suffix}${query}`, method, body);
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

  const seq = data?.game?.seq ?? 0;

  return {
    data,
    error,
    busy,
    wakeSignal,
    refresh: () => void refresh(),
    dismissError: () => setError(null),
    openLobby: (kind) => void send("/lobby", "POST", { kind }),
    joinSeat: () => void send("/seat", "POST"),
    leaveSeat: () => void send("/seat", "DELETE"),
    removeSeat: (userId) => void send(`/seats/${encodeURIComponent(userId)}`, "DELETE"),
    start: () => void send("/start", "POST"),
    act: (action) => void send("/actions", "POST", { seq, action }),
    advance: () => void send("/advance", "POST", { seq }),
    end: () => void send("/end", "POST"),
    generateReport: (locale) => void send("/report", "POST", { locale }),
  };
}
