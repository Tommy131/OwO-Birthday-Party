import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AuthMiddleware } from "../../auth/interface/httpRoutes.js";
import type { RealtimeHub } from "../../realtime/wsHub.js";
import type { SqliteSettingsStore } from "../../setup/infrastructure/sqliteSettingsStore.js";
import type { RoomService } from "../application/roomService.js";

const createRoomSchema = z.object({
  name: z.string().min(1).max(100),
});

export function registerRoomRoutes(
  app: FastifyInstance,
  roomService: RoomService,
  auth: AuthMiddleware,
  realtimeHub: RealtimeHub,
  settingsStore: SqliteSettingsStore
): void {
  app.get("/api/rooms", { preHandler: auth.requireAuth }, async (_request, reply) => {
    const rooms = roomService.listOpenRooms();
    return reply.code(200).send({ ok: true, data: { rooms } });
  });

  app.post("/api/rooms", { preHandler: auth.requireAuth }, async (request, reply) => {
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

  app.get("/api/rooms/:code", { preHandler: auth.requireAuth }, async (request, reply) => {
    const { code } = request.params as { code: string };
    const res = roomService.getRoomSnapshot(code);
    if (!res.ok) {
      return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
    }
    return reply.code(200).send({ ok: true, data: res.data });
  });

  app.post("/api/rooms/:code/join", { preHandler: auth.requireAuth }, async (request, reply) => {
    const { code } = request.params as { code: string };
    const res = roomService.joinRoom(request.authUser!, code);
    if (!res.ok) {
      return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
    }
    realtimeHub.broadcastPublic(res.data.room.code, {
      type: "room.members.updated",
      payload: {
        roomCode: res.data.room.code,
        members: res.data.members,
      },
    });
    return reply.code(200).send({ ok: true, data: res.data });
  });
}
