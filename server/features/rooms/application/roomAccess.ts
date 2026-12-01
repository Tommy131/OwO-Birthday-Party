import { appError, err, ok, type Result } from "../../../framework/result.js";
import type { AuthUser } from "../../auth/domain/types.js";
import type { RoomEntity } from "../domain/room.js";
import type { SqliteRoomStore } from "../infrastructure/sqliteRoomStore.js";

/**
 * Gate for every room-scoped feature. Membership comes only from an explicit join.
 * Closed rooms stay readable (album export) but reject changes.
 */
export function resolveRoomAccess(
  roomStore: SqliteRoomStore,
  user: AuthUser,
  roomCode: string,
  mode: "read" | "write"
): Result<RoomEntity> {
  const room = roomStore.findByCode(roomCode);
  if (!room) {
    return err(appError("NOT_FOUND", "rooms.notFound", "Room not found", 404));
  }
  if (!roomStore.isMember(room.id, user.id)) {
    return err(appError("FORBIDDEN", "rooms.notMember", "Join the room first", 403));
  }
  if (mode === "write" && room.status !== "open") {
    return err(appError("CONFLICT", "rooms.closed", "Room is closed", 409));
  }
  return ok(room);
}
