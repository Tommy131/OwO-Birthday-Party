/** The strokes one canvas shows: local drawing applied at once, others' drawing as it arrives. */
import { useEffect, useRef, useState } from "react";
import { applyCanvasOp, type CanvasOp, type DrawingStroke } from "@domain/drawing";
import { apiSend } from "@app/apiClient";
import type { RoomBus } from "@app/useLiveRoom";
import {
  createStrokeSender,
  isOwnEcho,
  rebaseStrokes,
  type CanvasRole,
  type StrokeSender,
} from "../domain/strokeSync";

export const NO_STROKES: DrawingStroke[] = [];

interface LiveStrokesOptions {
  roomCode: string;
  gameId: string;
  userId: string;
  role: CanvasRole;
  /** The server's last snapshot; pass `NO_STROKES`, never a new empty array. */
  serverStrokes: DrawingStroke[];
  /** Changes whenever the canvas is a different one (next round, next step). */
  syncKey: string;
  /** Needed to see others draw; omit for canvases nobody else touches. */
  bus?: RoomBus | undefined;
  /** Only ops of this round apply. */
  round?: number | undefined;
  maxStrokes?: number | undefined;
  /** Shared canvases tag every stroke with its author, as the server does. */
  tagAuthor?: boolean | undefined;
}

function tagOp(op: CanvasOp, authorUserId: string): CanvasOp {
  return op.op === "upsert_stroke"
    ? { op: "upsert_stroke", stroke: { ...op.stroke, authorUserId } }
    : { op: op.op, authorUserId };
}

export function useLiveStrokes({
  roomCode,
  gameId,
  userId,
  role,
  serverStrokes,
  syncKey,
  bus,
  round,
  maxStrokes,
  tagAuthor = false,
}: LiveStrokesOptions) {
  const [strokes, setStrokes] = useState<DrawingStroke[]>(serverStrokes);
  const [failed, setFailed] = useState(false);
  const senderRef = useRef<StrokeSender | null>(null);

  if (!senderRef.current) {
    senderRef.current = createStrokeSender(
      async (op) => {
        const res = await apiSend(`/api/rooms/${encodeURIComponent(roomCode)}/game/draw`, "POST", {
          // The server tags authors itself.
          op: op.op === "upsert_stroke" ? op : { op: op.op },
          gameId,
        });
        if (res.ok) {
          setFailed(false);
          return "ok";
        }
        // A lost connection is worth another try; "the round is over" is not.
        return ["NETWORK_ERROR", "SERVER_ERROR", "RATE_LIMITED"].includes(res.error.code)
          ? "retry"
          : "rejected";
      },
      () => setFailed(true)
    );
  }
  const sender = senderRef.current;

  useEffect(() => {
    sender.clear();
    setFailed(false);
  }, [sender, syncKey]);

  // The drawer's own screen is ahead of any snapshot, so only a new canvas resets it.
  const snapshot = role === "owner" ? null : serverStrokes;
  useEffect(() => {
    setStrokes(rebaseStrokes(serverStrokes, sender.pending(), maxStrokes));
    // `serverStrokes` is tracked through `snapshot` unless this screen owns the canvas.
  }, [syncKey, snapshot, sender, maxStrokes]);

  useEffect(() => {
    if (!bus) return;
    return bus.subscribe((frame) => {
      if (frame.type !== "game.canvas.updated") return;
      const payload = frame.payload as { gameId?: string; round?: number; op?: CanvasOp };
      if (payload.gameId !== gameId || !payload.op) return;
      if (round !== undefined && payload.round !== round) return;
      if (isOwnEcho(payload.op, role, userId)) return;
      setStrokes((prev) => applyCanvasOp(prev, payload.op!, maxStrokes));
    });
  }, [bus, gameId, round, role, userId, maxStrokes]);

  const applyOp = (op: CanvasOp) => {
    const applied = tagAuthor && userId ? tagOp(op, userId) : op;
    setStrokes((prev) => applyCanvasOp(prev, applied, maxStrokes));
    sender.push(applied);
  };

  return { strokes, applyOp, failed };
}
