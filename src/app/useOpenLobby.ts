/** Notices a waiting room this player has not joined, so it can be announced on any page. */
import { useCallback, useEffect, useState } from "react";
import type { GameEnvelope, GameKind } from "@domain/gameViews";
import { useResync } from "@core/realtime/useResync";
import { apiFetch } from "@app/apiClient";
import type { RoomBus } from "@app/useLiveRoom";

export interface OpenLobby {
  gameId: string;
  kind: GameKind;
}

export function useOpenLobby(
  roomCode: string | null,
  bus: RoomBus
): { lobby: OpenLobby | null; dismiss: () => void } {
  const [lobby, setLobby] = useState<OpenLobby | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!roomCode) {
      setLobby(null);
      return;
    }
    const res = await apiFetch<GameEnvelope>(`/api/rooms/${encodeURIComponent(roomCode)}/game`);
    if (!res.ok) return;
    const games = res.data.games?.length
      ? res.data.games
      : [res.data.game, res.data.side].filter((g): g is NonNullable<typeof g> => Boolean(g));
    const waiting = games.find((game) => game.stage === "lobby" && !game.seated);
    setLobby(waiting ? { gameId: waiting.gameId, kind: waiting.kind } : null);
  }, [roomCode]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useResync(() => void refresh());

  useEffect(
    () =>
      bus.subscribe((frame) => {
        if (frame.type === "game.state.updated" || frame.type === "room.snapshot") {
          void refresh();
        }
      }),
    [bus, refresh]
  );

  return {
    lobby: lobby && lobby.gameId !== dismissed ? lobby : null,
    dismiss: () => setDismissed(lobby?.gameId ?? null),
  };
}
