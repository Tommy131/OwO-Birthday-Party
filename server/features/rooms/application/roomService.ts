import { appError, err, ok, type Result } from "../../../framework/result.js";
import type { AuthUser } from "../../auth/domain/types.js";
import { generateRoomCode, type RoomEntity, type RoomMemberView } from "../domain/room.js";
import type { SqliteRoomStore } from "../infrastructure/sqliteRoomStore.js";

export class RoomService {
  constructor(private readonly roomStore: SqliteRoomStore) {}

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

  listOpenRooms(): RoomEntity[] {
    return this.roomStore.listOpenRooms();
  }

  getRoomSnapshot(code: string): Result<{ room: RoomEntity; members: RoomMemberView[] }> {
    const room = this.roomStore.findByCode(code);
    if (!room) {
      return err(appError("NOT_FOUND", "rooms.notFound", "Room not found", 404));
    }
    return ok({
      room,
      members: this.roomStore.listMembers(room.id),
    });
  }

  joinRoom(user: AuthUser, code: string): Result<{ room: RoomEntity; members: RoomMemberView[] }> {
    const room = this.roomStore.findByCode(code);
    if (!room) {
      return err(appError("NOT_FOUND", "rooms.notFound", "Room not found", 404));
    }
    if (room.status !== "open") {
      return err(appError("CONFLICT", "rooms.closed", "Room is closed", 409));
    }
    this.roomStore.addMember(room.id, user.id);
    return ok({
      room,
      members: this.roomStore.listMembers(room.id),
    });
  }
}
