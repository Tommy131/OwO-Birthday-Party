import { useEffect, useRef, useState } from "react";

export type RoomWsState = "disconnected" | "connecting" | "connected";

/** One frame of the room socket. `room.snapshot` opens every (re)connection. */
export interface RoomFrame {
  channel: "public" | "private";
  type: string;
  payload: Record<string, unknown>;
}

interface UseRoomRealtimeOptions {
  roomCode: string | null;
  onFrame: (frame: RoomFrame) => void;
  /** A connection attempt failed or an open connection dropped. */
  onDropped?: ((failedAttempts: number) => void) | undefined;
}

const BACKOFF_STEPS_MS = [1000, 2000, 4000, 8000];
const PING_INTERVAL_MS = 25_000;

export function useRoomRealtime(options: UseRoomRealtimeOptions): { wsState: RoomWsState } {
  const [wsState, setWsState] = useState<RoomWsState>("disconnected");
  const handlersRef = useRef(options);
  handlersRef.current = options;
  const { roomCode } = options;

  useEffect(() => {
    if (!roomCode) {
      setWsState("disconnected");
      return;
    }

    let disposed = false;
    let attempt = 0;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | undefined;
    let pingTimer: number | undefined;

    const connect = () => {
      window.clearTimeout(reconnectTimer);
      if (disposed) {
        return;
      }
      setWsState("connecting");

      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      ws = new WebSocket(`${proto}//${window.location.host}/ws?room=${encodeURIComponent(roomCode)}`);

      ws.onopen = () => {
        attempt = 0;
        setWsState("connected");
        pingTimer = window.setInterval(() => {
          if (ws?.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "ping" }));
          }
        }, PING_INTERVAL_MS);
      };

      ws.onmessage = (evt) => {
        if (disposed) {
          return;
        }
        try {
          handlersRef.current.onFrame(JSON.parse(String(evt.data)) as RoomFrame);
        } catch {
          // ignore invalid JSON frames
        }
      };

      ws.onclose = () => {
        window.clearInterval(pingTimer);
        if (disposed) {
          return;
        }
        setWsState("disconnected");
        const delay = BACKOFF_STEPS_MS[Math.min(attempt, BACKOFF_STEPS_MS.length - 1)]!;
        attempt += 1;
        handlersRef.current.onDropped?.(attempt);
        reconnectTimer = window.setTimeout(connect, delay);
      };
      ws.onerror = () => {
        ws?.close();
      };
    };

    // A phone that wakes up should not sit out the rest of a long backoff.
    const handleVisible = () => {
      if (document.visibilityState === "visible" && ws?.readyState === WebSocket.CLOSED) {
        attempt = 0;
        connect();
      }
    };
    document.addEventListener("visibilitychange", handleVisible);
    connect();

    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", handleVisible);
      window.clearTimeout(reconnectTimer);
      window.clearInterval(pingTimer);
      if (ws) {
        ws.onclose = null;
        ws.onerror = null;
        ws.close();
        ws = null;
      }
      setWsState("disconnected");
    };
  }, [roomCode]);

  return { wsState };
}
