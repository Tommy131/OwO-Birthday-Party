/** The viewer's own projection of the room's matches, refreshed whenever the server says so. */
import { useCallback, useEffect, useRef, useState } from "react";
import type { GameAction, GameEnvelope, GameKind } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { useResync } from "@core/realtime/useResync";
import { apiFetch, apiSend, type ApiErrorBody } from "@app/apiClient";
import type { RoomBus } from "@app/useLiveRoom";

export interface GameSessionApi {
  data: GameEnvelope | null;
  error: ApiErrorBody | null;
  busy: boolean;
  refresh(): void;
  dismissError(): void;
  openLobby(kind: GameKind, playAgainGameId?: string): Promise<string | null>;
  joinSeat(gameId: string): Promise<void>;
  leaveSeat(gameId: string): Promise<void>;
  removeSeat(gameId: string, userId: string): Promise<void>;
  start(gameId: string): Promise<void>;
  setSpeechSeconds(gameId: string, seconds: number): Promise<void>;
  act(gameId: string, action: GameAction): Promise<void>;
  advance(gameId: string): Promise<void>;
  end(gameId: string): Promise<void>;
  generateReport(gameId: string, locale: SupportedLocale): Promise<void>;
}

export function useGameSession(
  roomCode: string,
  bus: RoomBus,
  options: { godView?: boolean; audience?: boolean; gameId?: string | null } = {}
): GameSessionApi {
  const [data, setData] = useState<GameEnvelope | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [busy, setBusy] = useState(false);
  const requestRef = useRef(0);

  const base = `/api/rooms/${encodeURIComponent(roomCode)}/game`;
  const buildQuery = useCallback(
    (overrideGameId?: string | null) => {
      const params = new URLSearchParams();
      if (options.audience) params.set("audience", "1");
      else if (options.godView) params.set("godView", "1");
      const gid = overrideGameId !== undefined ? overrideGameId : options.gameId;
      if (gid) params.set("gameId", gid);
      return params.size > 0 ? `?${params.toString()}` : "";
    },
    [options.audience, options.godView, options.gameId]
  );

  const refresh = useCallback(async () => {
    const request = ++requestRef.current;
    const res = await apiFetch<GameEnvelope>(`${base}${buildQuery()}`);
    // A slower, older response must not overwrite a newer one.
    if (request !== requestRef.current) return;
    if (res.ok) {
      setData(res.data);
    } else {
      setError(res.error);
    }
  }, [base, buildQuery]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useResync(() => void refresh());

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
    targetGameId?: string | null
  ): Promise<GameEnvelope | null> => {
    setBusy(true);
    const request = ++requestRef.current;
    const search = buildQuery(targetGameId);
    const res = await apiSend<GameEnvelope>(`${base}${suffix}${search}`, method, body);
    setBusy(false);
    if (res.ok) {
      setError(null);
      if (request === requestRef.current) setData(res.data);
      return res.data;
    } else {
      setError(res.error);
      // The usual cause is that the match moved on; show where it is now.
      void refresh();
      return null;
    }
  };

  const seqOf = (gameId: string) =>
    data?.games.find((g) => g.gameId === gameId)?.seq ??
    (data?.game?.gameId === gameId ? data.game.seq : undefined) ??
    (data?.side?.gameId === gameId ? data.side.seq : undefined) ??
    0;

  return {
    data,
    error,
    busy,
    refresh: () => void refresh(),
    dismissError: () => setError(null),
    async openLobby(kind, playAgainGameId) {
      const next = await send(
        "/lobby",
        "POST",
        playAgainGameId ? { kind, playAgainGameId } : { kind },
        null
      );
      if (!next) return null;
      if (kind === "missions") return next.side?.gameId ?? null;
      return next.game?.gameId ?? next.games.find((g) => g.kind === kind && g.stage === "lobby")?.gameId ?? null;
    },
    async joinSeat(gameId) {
      await send("/seat", "POST", undefined, gameId);
    },
    async leaveSeat(gameId) {
      await send("/seat", "DELETE", undefined, gameId);
    },
    async removeSeat(gameId, userId) {
      await send(`/seats/${encodeURIComponent(userId)}`, "DELETE", undefined, gameId);
    },
    async start(gameId) {
      await send("/start", "POST", undefined, gameId);
    },
    async setSpeechSeconds(gameId, speechSeconds) {
      await send("/options", "POST", { speechSeconds }, gameId);
    },
    async act(gameId, action) {
      await send("/actions", "POST", { seq: seqOf(gameId), action, gameId }, gameId);
    },
    async advance(gameId) {
      await send("/advance", "POST", { seq: seqOf(gameId) }, gameId);
    },
    async end(gameId) {
      await send("/end", "POST", undefined, gameId);
    },
    async generateReport(gameId, locale) {
      await send("/report", "POST", { locale }, gameId);
    },
  };
}
