import { useEffect, useRef, useState } from "react";
import type {
  DanmuMessage,
  PolaroidPhotoItem,
  PolaroidReactionType,
  RoomInfo,
  RoomMember,
  SpotifyQueueItem,
  SpotifySessionConfig,
} from "@domain/types";

export type RoomWsState = "disconnected" | "connecting" | "connected";

interface UseRoomRealtimeOptions {
  enabled: boolean;
  roomCode: string | null;
  onRoomSnapshot?: (room: RoomInfo, members: RoomMember[]) => void;
  onMembersUpdated?: (members: RoomMember[]) => void;
  onPhotoAdded?: (photo: PolaroidPhotoItem) => void;
  onPhotoMoved?: (payload: { photoId: string; x: number; y: number; zIndex: number }) => void;
  onPhotoReacted?: (payload: {
    photoId: string;
    reactionUsers: Record<PolaroidReactionType, string[]>;
  }) => void;
  onDanmuAdded?: (danmu: DanmuMessage) => void;
  onSpotifyQueueUpdated?: (queue: SpotifyQueueItem[]) => void;
  onSpotifySessionUpdated?: (session: SpotifySessionConfig | null) => void;
  onGameStateUpdated?: () => void;
  onPrivateWake?: (payload: { phase?: string; role?: string }) => void;
}

const BACKOFF_STEPS_MS = [1000, 2000, 4000, 8000];

export function useRoomRealtime(options: UseRoomRealtimeOptions): { wsState: RoomWsState } {
  const [wsState, setWsState] = useState<RoomWsState>("disconnected");
  const handlersRef = useRef(options);
  handlersRef.current = options;

  useEffect(() => {
    if (!options.enabled || !options.roomCode || typeof window === "undefined") {
      setWsState("disconnected");
      return;
    }

    const roomCode = options.roomCode;
    let disposed = false;
    let attempt = 0;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;

    const clearTimers = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (pingTimer !== null) {
        window.clearInterval(pingTimer);
        pingTimer = null;
      }
    };

    const connect = () => {
      if (disposed) {
        return;
      }
      clearTimers();
      setWsState("connecting");

      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      ws = new WebSocket(`${proto}//${window.location.host}/ws?room=${encodeURIComponent(roomCode)}`);

      ws.onopen = () => {
        if (disposed) {
          return;
        }
        attempt = 0;
        setWsState("connected");
        pingTimer = window.setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "ping" }));
          }
        }, 25000);
      };

      ws.onmessage = (evt) => {
        if (disposed) {
          return;
        }
        try {
          const msg = JSON.parse(String(evt.data)) as {
            channel: "public" | "private";
            type: string;
            payload: Record<string, unknown>;
          };
          const h = handlersRef.current;

          if (msg.channel === "public") {
            if (msg.type === "room.snapshot") {
              const room = msg.payload.room as RoomInfo | undefined;
              const members = msg.payload.members as RoomMember[] | undefined;
              if (room && members) {
                h.onRoomSnapshot?.(room, members);
              }
            } else if (msg.type === "room.members.updated") {
              const members = msg.payload.members as RoomMember[] | undefined;
              if (members) {
                h.onMembersUpdated?.(members);
              }
            } else if (msg.type === "photo.added") {
              const photo = msg.payload.photo as PolaroidPhotoItem | undefined;
              if (photo) {
                h.onPhotoAdded?.(photo);
              }
            } else if (msg.type === "photo.moved") {
              const p = msg.payload as { photoId?: string; x?: number; y?: number; zIndex?: number };
              if (p.photoId && typeof p.x === "number" && typeof p.y === "number" && typeof p.zIndex === "number") {
                h.onPhotoMoved?.({ photoId: p.photoId, x: p.x, y: p.y, zIndex: p.zIndex });
              }
            } else if (msg.type === "photo.reacted") {
              const p = msg.payload as {
                photoId?: string;
                reactionUsers?: Record<PolaroidReactionType, string[]>;
              };
              if (p.photoId && p.reactionUsers) {
                h.onPhotoReacted?.({ photoId: p.photoId, reactionUsers: p.reactionUsers });
              }
            } else if (msg.type === "danmu.added") {
              const danmu = msg.payload.danmu as DanmuMessage | undefined;
              if (danmu) {
                h.onDanmuAdded?.(danmu);
              }
            } else if (msg.type === "spotify.queue.updated") {
              const queue = msg.payload.queue as SpotifyQueueItem[] | undefined;
              if (Array.isArray(queue)) {
                h.onSpotifyQueueUpdated?.(queue);
              }
            } else if (msg.type === "spotify.session.updated") {
              const session = (msg.payload.session as SpotifySessionConfig | null | undefined) ?? null;
              h.onSpotifySessionUpdated?.(session);
            } else if (msg.type === "game.state.updated") {
              h.onGameStateUpdated?.();
            }
          } else if (msg.channel === "private") {
            if (msg.type === "game.private.wake") {
              h.onPrivateWake?.(msg.payload as { phase?: string; role?: string });
            } else if (msg.type === "game.private.role") {
              h.onGameStateUpdated?.();
            }
          }
        } catch {
          // ignore invalid JSON frames
        }
      };

      const scheduleReconnect = () => {
        clearTimers();
        if (disposed) {
          return;
        }
        setWsState("disconnected");
        const delay = BACKOFF_STEPS_MS[Math.min(attempt, BACKOFF_STEPS_MS.length - 1)] ?? 8000;
        attempt += 1;
        reconnectTimer = window.setTimeout(connect, delay);
      };

      ws.onclose = scheduleReconnect;
      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();

    return () => {
      disposed = true;
      clearTimers();
      if (ws) {
        ws.onclose = null;
        ws.onerror = null;
        ws.close();
        ws = null;
      }
      setWsState("disconnected");
    };
  }, [options.enabled, options.roomCode]);

  return { wsState };
}
