import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Result } from "../../../framework/result.js";
import type { AuthMiddleware } from "../../auth/interface/httpRoutes.js";
import type { RealtimeHub } from "../../realtime/wsHub.js";
import type { SqliteSettingsStore } from "../../setup/infrastructure/sqliteSettingsStore.js";
import type { RoomService, RoomSnapshot } from "../application/roomService.js";
import type { RoomEntity } from "../domain/room.js";

const createRoomSchema = z.object({
  name: z.string().min(1).max(100),
});

const countdownSchema = z.object({
  cakeTimeUtc: z.string().datetime({ offset: true }).nullable(),
});

/** Lets other features clean up their room-scoped state. */
export interface RoomLifecycleHooks {
  onClosed(room: RoomEntity): void;
  onMemberRemoved(room: RoomEntity, userId: string): void;
}

function send<T>(reply: FastifyReply, result: Result<T>) {
  if (!result.ok) {
    return reply.code(result.error.statusCode).send({ ok: false, error: result.error });
  }
  return reply.code(200).send({ ok: true, data: result.data });
}

export function registerRoomRoutes(
  app: FastifyInstance,
  roomService: RoomService,
  auth: AuthMiddleware,
  realtimeHub: RealtimeHub,
  settingsStore: SqliteSettingsStore,
  hooks: RoomLifecycleHooks
): void {
  const guard = { preHandler: auth.requireAuth };
  const codeOf = (request: FastifyRequest) => (request.params as { code: string }).code;

  const announceMembers = (snapshot: RoomSnapshot) => {
    realtimeHub.broadcastPublic(snapshot.room.code, {
      type: "room.members.updated",
      payload: { roomCode: snapshot.room.code, members: snapshot.members },
    });
  };

  app.get("/api/rooms/current", guard, async (request, reply) => {
    const { preferred } = (request.query ?? {}) as { preferred?: string };
    return reply
      .code(200)
      .send({ ok: true, data: roomService.currentRooms(request.authUser!, preferred) });
  });

  app.post("/api/rooms", guard, async (request, reply) => {
    const settings = settingsStore.getSettings();
    if (settings.roomCreationPolicy === "admin_only" && request.authUser?.role !== "host") {
      return reply.code(403).send({
        ok: false,
        error: {
          code: "FORBIDDEN",
          messageKey: "rooms.hostRequired",
          message: "Only hosts are allowed to create new rooms",
        },
      });
    }

    const parsed = createRoomSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          messageKey: "rooms.invalidName",
          message: "Invalid room name",
        },
      });
    }
    const res = roomService.createRoom(request.authUser!, parsed.data.name);
    if (!res.ok) {
      return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
    }
    return reply.code(201).send({ ok: true, data: { room: res.data } });
  });

  app.get("/api/rooms/:code", guard, async (request, reply) =>
    send(reply, roomService.getRoomSnapshot(request.authUser!, codeOf(request)))
  );

  app.post("/api/rooms/:code/join", guard, async (request, reply) => {
    const res = roomService.joinRoom(request.authUser!, codeOf(request));
    if (res.ok) {
      announceMembers(res.data);
    }
    return send(reply, res);
  });

  app.post("/api/rooms/:code/close", guard, async (request, reply) => {
    const res = roomService.closeRoom(request.authUser!, codeOf(request));
    if (!res.ok) return send(reply, res);
    hooks.onClosed(res.data);
    realtimeHub.broadcastPublic(res.data.code, {
      type: "room.closed",
      payload: { roomCode: res.data.code },
    });
    return reply.code(200).send({ ok: true, data: { room: res.data } });
  });

  app.delete("/api/rooms/:code/members/:userId", guard, async (request, reply) => {
    const { userId } = request.params as { userId: string };
    const res = roomService.removeMember(request.authUser!, codeOf(request), userId);
    if (!res.ok) return send(reply, res);
    realtimeHub.sendPrivate(res.data.room.code, userId, {
      type: "room.removed",
      payload: { roomCode: res.data.room.code },
    });
    realtimeHub.disconnectUser(res.data.room.code, userId);
    hooks.onMemberRemoved(res.data.room, userId);
    announceMembers(res.data);
    return send(reply, res);
  });

  app.get("/api/rooms/:code/countdown", guard, async (request, reply) =>
    send(reply, roomService.getCountdown(request.authUser!, codeOf(request)))
  );

  app.put("/api/rooms/:code/countdown", guard, async (request, reply) => {
    const parsed = countdownSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          messageKey: "tv.invalidCakeTime",
          message: "Invalid countdown time",
        },
      });
    }
    const code = codeOf(request);
    const res = roomService.setCountdown(request.authUser!, code, parsed.data.cakeTimeUtc);
    if (res.ok) {
      realtimeHub.broadcastPublic(code, { type: "countdown.updated", payload: { ...res.data } });
    }
    return send(reply, res);
  });
}
