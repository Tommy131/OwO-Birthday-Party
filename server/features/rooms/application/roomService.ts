import { appError, err, ok, type Result } from "../../../framework/result.js";
import type { AuthUser } from "../../auth/domain/types.js";
import { generateRoomCode, type RoomEntity, type RoomMemberView } from "../domain/room.js";
import type { SqliteRoomStore } from "../infrastructure/sqliteRoomStore.js";
import { resolveRoomAccess } from "./roomAccess.js";

export interface RoomSnapshot {
  room: RoomEntity;
  members: RoomMemberView[];
}

export interface CurrentRooms {
  /** The room a client should enter without asking, if the choice is unambiguous. */
  suggested: RoomEntity | null;
  openRooms: RoomEntity[];
}

export interface CakeCountdown {
  cakeTimeUtc: string | null;
  source: "room" | "invitation" | "none";
}

const hostRequired = () =>
  err(appError("FORBIDDEN", "rooms.hostRequired", "Host permission required", 403));

export class RoomService {
  constructor(
    private readonly roomStore: SqliteRoomStore,
    private readonly defaultCakeTime: () => string | null = () => null
  ) {}

  createRoom(hostUser: AuthUser, name: string): Result<RoomEntity> {
    const trimmed = name.trim();
    if (!trimmed) {
      return err(appError("VALIDATION_ERROR", "rooms.invalidName", "Room name required", 400));
    }

    let code = generateRoomCode();
    for (let i = 0; i < 5; i += 1) {
      if (!this.roomStore.findByCode(code)) {
        break;
      }
      code = generateRoomCode();
    }

    const room = this.roomStore.createRoom({
      code,
      name: trimmed,
      hostUserId: hostUser.id,
    });
    return ok(room);
  }

  /** Remembered room first, otherwise the only open one; several open rooms need a choice. */
  currentRooms(user: AuthUser, preferredCode?: string): CurrentRooms {
    const openRooms = this.roomStore.listOpenRooms(user.id);
    const preferred = preferredCode?.trim().toUpperCase();
    const suggested =
      openRooms.find((r) => r.code === preferred) ??
      (openRooms.length === 1 ? openRooms[0]! : null);
    return { suggested, openRooms };
  }

  getRoomSnapshot(user: AuthUser, code: string): Result<RoomSnapshot> {
    const room = resolveRoomAccess(this.roomStore, user, code, "read");
    if (!room.ok) return room;
    return ok({ room: room.data, members: this.roomStore.listMembers(room.data.id) });
  }

  joinRoom(user: AuthUser, code: string): Result<RoomSnapshot> {
    const room = this.roomStore.findByCode(code);
    if (!room) {
      return err(appError("NOT_FOUND", "rooms.notFound", "Room not found", 404));
    }
    if (room.status !== "open") {
      return err(appError("CONFLICT", "rooms.closed", "Room is closed", 409));
    }
    if (this.roomStore.isRemoved(room.id, user.id)) {
      return err(appError("FORBIDDEN", "rooms.removed", "You were removed from this room", 403));
    }
    this.roomStore.addMember(room.id, user.id);
    return ok({
      room,
      members: this.roomStore.listMembers(room.id),
    });
  }

  closeRoom(user: AuthUser, code: string): Result<RoomEntity> {
    if (user.role !== "host") return hostRequired();
    const room = resolveRoomAccess(this.roomStore, user, code, "write");
    if (!room.ok) return room;
    this.roomStore.closeRoom(room.data.id);
    return ok({ ...room.data, status: "closed" });
  }

  removeMember(user: AuthUser, code: string, targetUserId: string): Result<RoomSnapshot> {
    if (user.role !== "host") return hostRequired();
    const room = resolveRoomAccess(this.roomStore, user, code, "write");
    if (!room.ok) return room;
    if (targetUserId === user.id) {
      return err(
        appError("BAD_REQUEST", "rooms.cannotRemoveSelf", "You cannot remove yourself", 400)
      );
    }
    if (!this.roomStore.isMember(room.data.id, targetUserId)) {
      return err(appError("NOT_FOUND", "rooms.memberNotFound", "Member not found", 404));
    }
    this.roomStore.removeMember(room.data.id, targetUserId);
    return ok({ room: room.data, members: this.roomStore.listMembers(room.data.id) });
  }

  getCountdown(user: AuthUser, code: string): Result<CakeCountdown> {
    const room = resolveRoomAccess(this.roomStore, user, code, "read");
    if (!room.ok) return room;
    return ok(this.countdownOf(room.data.id));
  }

  setCountdown(user: AuthUser, code: string, cakeTimeUtc: string | null): Result<CakeCountdown> {
    if (user.role !== "host") return hostRequired();
    const room = resolveRoomAccess(this.roomStore, user, code, "write");
    if (!room.ok) return room;
    this.roomStore.setCakeTime(
      room.data.id,
      cakeTimeUtc ? new Date(cakeTimeUtc).toISOString() : null
    );
    return ok(this.countdownOf(room.data.id));
  }

  private countdownOf(roomId: string): CakeCountdown {
    const own = this.roomStore.getCakeTime(roomId);
    if (own) return { cakeTimeUtc: own, source: "room" };
    const fallback = this.defaultCakeTime();
    return fallback
      ? { cakeTimeUtc: fallback, source: "invitation" }
      : { cakeTimeUtc: null, source: "none" };
  }
}
