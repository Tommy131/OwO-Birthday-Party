import type { IncomingMessage, Server as HttpServer } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocket, WebSocketServer } from "ws";
import type { Logger } from "../../framework/logger.js";
import type { AuthMiddleware } from "../auth/interface/httpRoutes.js";
import type { RoomService } from "../rooms/application/roomService.js";

export interface PublicWsEvent {
  type: string;
  payload: Record<string, unknown>;
}

export interface PrivateWsEvent {
  type: string;
  payload: Record<string, unknown>;
}

export class RealtimeHub {
  private readonly wss = new WebSocketServer({ noServer: true });
  private readonly rooms = new Map<string, Map<string, Set<WebSocket>>>();

  /** Sockets following the instance-wide party player (no room needed). */
  private readonly playerSockets = new Set<WebSocket>();

  constructor(private readonly logger: Logger) {}

  attachToServer(
    httpServer: HttpServer,
    auth: AuthMiddleware,
    roomService: RoomService
  ): void {
    httpServer.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
      const reqUrl = new URL(req.url ?? "/", "http://127.0.0.1");
      if (reqUrl.pathname !== "/ws") {
        socket.write("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return;
      }

      const user = auth.resolveUserFromCookieHeader(req.headers.cookie);
      if (!user) {
        socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return;
      }

      if (reqUrl.searchParams.get("scope") === "player") {
        this.wss.handleUpgrade(req, socket, head, (ws) => this.registerPlayerSocket(user.id, ws));
        return;
      }

      const roomCode = (reqUrl.searchParams.get("room") ?? "").trim().toUpperCase();
      if (!roomCode) {
        socket.write("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return;
      }

      const joinRes = roomService.joinRoom(user, roomCode);
      if (!joinRes.ok) {
        const status = joinRes.error.statusCode === 404 ? "404 Not Found" : "409 Conflict";
        socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
        socket.destroy();
        return;
      }

      this.wss.handleUpgrade(req, socket, head, (ws) => {
        this.registerSocket(joinRes.data.room.code, user.id, ws);
        this.sendToSocket(ws, {
          channel: "public",
          type: "room.snapshot",
          ts: new Date().toISOString(),
          payload: {
            room: joinRes.data.room,
            members: joinRes.data.members,
          },
        });
        this.broadcastPublic(joinRes.data.room.code, {
          type: "room.members.updated",
          payload: {
            roomCode: joinRes.data.room.code,
            members: joinRes.data.members,
          },
        });
      });
    });
  }

  private registerSocket(roomCode: string, userId: string, ws: WebSocket): void {
    let roomMap = this.rooms.get(roomCode);
    if (!roomMap) {
      roomMap = new Map();
      this.rooms.set(roomCode, roomMap);
    }
    let sockets = roomMap.get(userId);
    if (!sockets) {
      sockets = new Set();
      roomMap.set(userId, sockets);
    }
    sockets.add(ws);

    this.answerPings(ws);

    ws.on("close", () => {
      const currentRoom = this.rooms.get(roomCode);
      const userSockets = currentRoom?.get(userId);
      if (userSockets) {
        userSockets.delete(ws);
        if (userSockets.size === 0) {
          currentRoom?.delete(userId);
        }
      }
      if (currentRoom && currentRoom.size === 0) {
        this.rooms.delete(roomCode);
      }
    });

    ws.on("error", (err) => {
      this.logger.warn("WebSocket client error", {
        roomCode,
        userId,
        reason: err.message,
      });
    });
  }

  private answerPings(ws: WebSocket): void {
    ws.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString("utf8")) as { type?: string };
        if (msg.type === "ping") {
          this.sendToSocket(ws, {
            channel: "public",
            type: "pong",
            ts: new Date().toISOString(),
            payload: {},
          });
        }
      } catch {
        // Ignore malformed client frames cleanly
      }
    });
  }

  private registerPlayerSocket(userId: string, ws: WebSocket): void {
    this.playerSockets.add(ws);
    this.answerPings(ws);
    ws.on("close", () => this.playerSockets.delete(ws));
    ws.on("error", (err) => {
      this.logger.warn("WebSocket player client error", { userId, reason: err.message });
    });
  }

  broadcastPlayer(event: PublicWsEvent): void {
    const envelope = {
      channel: "public" as const,
      type: event.type,
      ts: new Date().toISOString(),
      payload: event.payload,
    };
    for (const ws of this.playerSockets) {
      this.sendToSocket(ws, envelope);
    }
  }

  broadcastPublic(roomCode: string, event: PublicWsEvent): void {
    const normalized = roomCode.trim().toUpperCase();
    const roomMap = this.rooms.get(normalized);
    if (!roomMap) {
      return;
    }
    const envelope = {
      channel: "public" as const,
      type: event.type,
      ts: new Date().toISOString(),
      payload: event.payload,
    };
    for (const sockets of roomMap.values()) {
      for (const ws of sockets) {
        this.sendToSocket(ws, envelope);
      }
    }
  }

  sendPrivate(roomCode: string, targetUserId: string, event: PrivateWsEvent): number {
    const normalized = roomCode.trim().toUpperCase();
    const sockets = this.rooms.get(normalized)?.get(targetUserId);
    if (!sockets || sockets.size === 0) {
      return 0;
    }
    const envelope = {
      channel: "private" as const,
      type: event.type,
      ts: new Date().toISOString(),
      payload: event.payload,
    };
    let delivered = 0;
    for (const ws of sockets) {
      if (this.sendToSocket(ws, envelope)) {
        delivered += 1;
      }
    }
    return delivered;
  }

  private sendToSocket(ws: WebSocket, data: unknown): boolean {
    if (ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    ws.send(JSON.stringify(data));
    return true;
  }

  async close(): Promise<void> {
    for (const roomMap of this.rooms.values()) {
      for (const sockets of roomMap.values()) {
        for (const ws of sockets) {
          ws.close(1001, "Server shutting down");
        }
      }
    }
    this.rooms.clear();
    for (const ws of this.playerSockets) {
      ws.close(1001, "Server shutting down");
    }
    this.playerSockets.clear();
    await new Promise<void>((resolve) => {
      this.wss.close(() => resolve());
    });
  }
}
