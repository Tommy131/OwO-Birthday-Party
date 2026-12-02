/**
 * The party room this device is in. The membership is restored after reloads and SSO round
 * trips, and room-scoped features follow the socket through {@link RoomBus}.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GameKind } from "@domain/gameViews";
import type { RoomInfo, RoomMember, UserProfile } from "@domain/types";
import { useResync } from "@core/realtime/useResync";
import { useRoomRealtime, type RoomFrame, type RoomWsState } from "@core/realtime/useRoomRealtime";
import { apiFetch, apiSend, type ApiErrorBody } from "@app/apiClient";

export const ROOM_STORAGE_KEY = "owo.party.room";
/** After this many failed connections the room itself is checked again. */
const RECHECK_AFTER_ATTEMPTS = 3;

export type RoomListener = (frame: RoomFrame) => void;

export interface RoomBus {
  subscribe(listener: RoomListener): () => void;
}

export interface LiveRoom {
  status: "loading" | "choosing" | "joined";
  room: RoomInfo | null;
  members: RoomMember[];
  onlineIds: string[];
  memberGames: Record<string, GameKind>;
  openRooms: RoomInfo[];
  wsState: RoomWsState;
  error: ApiErrorBody | null;
  /** Why the previous room was left, if the server ended it. */
  notice: "closed" | "removed" | null;
  bus: RoomBus;
  join(code: string): Promise<boolean>;
  create(name: string): Promise<boolean>;
  /** Go back to the room list on this device. */
  leave(): void;
  closeRoom(): Promise<ApiErrorBody | null>;
  removeMember(userId: string): Promise<ApiErrorBody | null>;
}

interface Snapshot {
  room: RoomInfo;
  members: RoomMember[];
  memberGames?: Record<string, GameKind>;
}

function readStoredCode(): string {
  try {
    return window.localStorage.getItem(ROOM_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function storeCode(code: string | null): void {
  try {
    if (code) {
      window.localStorage.setItem(ROOM_STORAGE_KEY, code);
    } else {
      window.localStorage.removeItem(ROOM_STORAGE_KEY);
    }
  } catch {
    // Private mode: the room is remembered for this page only.
  }
}

export function useLiveRoom(user: UserProfile | null, invitedCode: string | null): LiveRoom {
  const userId = user?.id ?? null;
  const [status, setStatus] = useState<LiveRoom["status"]>("loading");
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [onlineIds, setOnlineIds] = useState<string[]>([]);
  const [memberGames, setMemberGames] = useState<Record<string, GameKind>>({});
  const [openRooms, setOpenRooms] = useState<RoomInfo[]>([]);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [notice, setNotice] = useState<LiveRoom["notice"]>(null);
  const listenersRef = useRef(new Set<RoomListener>());
  const invitedRef = useRef(invitedCode);

  const bus = useMemo<RoomBus>(
    () => ({
      subscribe(listener) {
        listenersRef.current.add(listener);
        return () => listenersRef.current.delete(listener);
      },
    }),
    []
  );

  const enter = useCallback((snapshot: Snapshot) => {
    setRoom(snapshot.room);
    setMembers(snapshot.members);
    setMemberGames(snapshot.memberGames ?? {});
    setStatus("joined");
    setError(null);
    setNotice(null);
    storeCode(snapshot.room.code);
  }, []);

  const join = useCallback(
    async (code: string) => {
      const res = await apiSend<Snapshot>(
        `/api/rooms/${encodeURIComponent(code.trim().toUpperCase())}/join`,
        "POST"
      );
      if (res.ok) {
        enter(res.data);
        return true;
      }
      setError(res.error);
      return false;
    },
    [enter]
  );

  /** Show the room list, entering the unambiguous choice automatically. */
  const discover = useCallback(
    async (autoJoin: boolean) => {
      setRoom(null);
      setMembers([]);
      setOnlineIds([]);
      setMemberGames({});
      const res = await apiFetch<{ suggested: RoomInfo | null; openRooms: RoomInfo[] }>(
        `/api/rooms/current?preferred=${encodeURIComponent(readStoredCode())}`
      );
      if (!res.ok) {
        setError(res.error);
        setStatus("choosing");
        return;
      }
      setOpenRooms(res.data.openRooms);
      if (autoJoin && res.data.suggested && (await join(res.data.suggested.code))) {
        return;
      }
      setStatus("choosing");
    },
    [join]
  );

  useEffect(() => {
    if (!userId) {
      setStatus("loading");
      setRoom(null);
      setMembers([]);
      return;
    }
    const invited = invitedRef.current;
    invitedRef.current = null;
    void (async () => {
      // A scanned room link wins over whatever this device remembers.
      if (invited && (await join(invited))) {
        return;
      }
      await discover(!invited);
    })();
  }, [userId, join, discover]);

  /** Only the list of rooms to pick from; the room this device is in stays untouched. */
  const refreshOpenRooms = useCallback(async () => {
    if (!userId) return;
    const res = await apiFetch<{ suggested: RoomInfo | null; openRooms: RoomInfo[] }>(
      `/api/rooms/current?preferred=${encodeURIComponent(readStoredCode())}`
    );
    if (res.ok) setOpenRooms(res.data.openRooms);
  }, [userId]);

  // A room opened or closed by someone else shows up here without a reload. This socket is not
  // tied to a room, so it also reaches people who have not entered one yet.
  useEffect(() => {
    if (!userId) return;
    let disposed = false;
    let socket: WebSocket | null = null;
    let retry: number | undefined;
    let ping: number | undefined;
    const connect = () => {
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      socket = new WebSocket(`${proto}//${window.location.host}/ws?scope=player`);
      socket.onopen = () => {
        void refreshOpenRooms();
        ping = window.setInterval(() => socket?.send(JSON.stringify({ type: "ping" })), 25_000);
      };
      socket.onmessage = (evt) => {
        try {
          if ((JSON.parse(String(evt.data)) as { type?: string }).type === "rooms.changed") {
            void refreshOpenRooms();
          }
        } catch {
          // ignore malformed frames
        }
      };
      socket.onclose = () => {
        window.clearInterval(ping);
        if (!disposed) retry = window.setTimeout(connect, 3000);
      };
      socket.onerror = () => socket?.close();
    };
    connect();
    return () => {
      disposed = true;
      window.clearTimeout(retry);
      window.clearInterval(ping);
      if (socket) {
        socket.onclose = null;
        socket.close();
      }
    };
  }, [userId, refreshOpenRooms]);

  useResync(() => void refreshOpenRooms());

  const dropRoom = useCallback(
    (reason: "closed" | "removed") => {
      storeCode(null);
      setNotice(reason);
      void discover(false);
    },
    [discover]
  );

  const roomCode = room?.code ?? null;

  const { wsState } = useRoomRealtime({
    roomCode,
    onFrame: (frame) => {
      if (frame.type === "room.snapshot") {
        setRoom(frame.payload.room as RoomInfo);
        setMembers(frame.payload.members as RoomMember[]);
        setOnlineIds(frame.payload.online as string[]);
        if (frame.payload.memberGames && typeof frame.payload.memberGames === "object") {
          setMemberGames(frame.payload.memberGames as Record<string, GameKind>);
        }
      } else if (frame.type === "room.presence") {
        setOnlineIds(frame.payload.online as string[]);
      } else if (frame.type === "room.members.updated") {
        setMembers(frame.payload.members as RoomMember[]);
      } else if (frame.type === "game.state.updated") {
        if (frame.payload.memberGames && typeof frame.payload.memberGames === "object") {
          setMemberGames(frame.payload.memberGames as Record<string, GameKind>);
        }
      } else if (frame.type === "room.closed") {
        dropRoom("closed");
        return;
      } else if (frame.type === "room.removed" && frame.channel === "private") {
        dropRoom("removed");
        return;
      }
      for (const listener of listenersRef.current) {
        listener(frame);
      }
    },
    onDropped: (attempts) => {
      if (attempts !== RECHECK_AFTER_ATTEMPTS || !roomCode) {
        return;
      }
      // The close or removal notice can be missed while the device was offline.
      void apiFetch<Snapshot>(`/api/rooms/${encodeURIComponent(roomCode)}`).then((res) => {
        if (res.ok && res.data.room.status === "closed") {
          dropRoom("closed");
        } else if (!res.ok && res.error.code === "FORBIDDEN") {
          dropRoom("removed");
        }
      });
    },
  });

  return {
    status,
    room,
    members,
    onlineIds,
    memberGames,
    openRooms,
    wsState,
    error,
    notice,
    bus,
    join,
    async create(name) {
      const res = await apiSend<{ room: RoomInfo }>("/api/rooms", "POST", { name });
      if (!res.ok) {
        setError(res.error);
        return false;
      }
      return join(res.data.room.code);
    },
    leave() {
      storeCode(null);
      void discover(false);
    },
    async closeRoom() {
      if (!roomCode) return null;
      const res = await apiSend(`/api/rooms/${encodeURIComponent(roomCode)}/close`, "POST");
      if (!res.ok) return res.error;
      dropRoom("closed");
      return null;
    },
    async removeMember(targetId) {
      if (!roomCode) return null;
      const res = await apiSend<Snapshot>(
        `/api/rooms/${encodeURIComponent(roomCode)}/members/${encodeURIComponent(targetId)}`,
        "DELETE"
      );
      if (!res.ok) return res.error;
      setMembers(res.data.members);
      return null;
    },
  };
}
