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

export const HEARTBEAT_INTERVAL_MS = 30_000;

const STATUS_TEXT: Record<number, string> = {
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  409: "Conflict",
};

function refuse(socket: Duplex, status: number): void {
  socket.write(
    `HTTP/1.1 ${status} ${STATUS_TEXT[status] ?? "Error"}\r\nConnection: close\r\n\r\n`
  );
  socket.destroy();
}

/** Browsers always send Origin; accept our own site and the host the request was sent to. */
export function isAllowedOrigin(
  origin: string | undefined,
  hostHeader: string | undefined,
  appBaseUrl: string
): boolean {
  if (!origin) {
    return true;
  }
  try {
    const parsed = new URL(origin);
    return parsed.host === hostHeader || parsed.origin === new URL(appBaseUrl).origin;
  } catch {
    return false;
  }
}

export class RealtimeHub {
  private readonly wss = new WebSocketServer({ noServer: true });
  private readonly rooms = new Map<string, Map<string, Set<WebSocket>>>();

  /** Sockets following the instance-wide party player (no room needed). */
  private readonly playerSockets = new Set<WebSocket>();

  /** Sockets that answered the previous heartbeat ping. */
  private readonly responsive = new WeakSet<WebSocket>();
  private readonly heartbeat: NodeJS.Timeout;

  constructor(
    private readonly logger: Logger,
    heartbeatMs = HEARTBEAT_INTERVAL_MS
  ) {
    this.heartbeat = setInterval(() => this.checkHeartbeats(), heartbeatMs);
    this.heartbeat.unref();
  }

  attachToServer(
    httpServer: HttpServer,
    auth: AuthMiddleware,
    roomService: RoomService,
    appBaseUrl: string
  ): void {
    httpServer.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
      const reqUrl = new URL(req.url ?? "/", "http://127.0.0.1");
      if (reqUrl.pathname !== "/ws") {
        refuse(socket, 404);
        return;
      }
      if (!isAllowedOrigin(req.headers.origin, req.headers.host, appBaseUrl)) {
        refuse(socket, 403);
        return;
      }

      const user = auth.resolveUserFromCookieHeader(req.headers.cookie);
      if (!user) {
        refuse(socket, 401);
        return;
      }

      if (reqUrl.searchParams.get("scope") === "player") {
        this.wss.handleUpgrade(req, socket, head, (ws) => this.registerPlayerSocket(user.id, ws));
        return;
      }

      const roomCode = (reqUrl.searchParams.get("room") ?? "").trim().toUpperCase();
      if (!roomCode) {
        refuse(socket, 400);
        return;
      }

      // Joining is an explicit HTTP action; the socket only follows rooms the user is in.
      const snapshot = roomService.getRoomSnapshot(user, roomCode);
      if (!snapshot.ok) {
        refuse(socket, snapshot.error.statusCode);
        return;
      }
      if (snapshot.data.room.status !== "open") {
        refuse(socket, 409);
        return;
      }

      this.wss.handleUpgrade(req, socket, head, (ws) => {
        const { room, members, memberGames } = snapshot.data;
        this.registerSocket(room.code, user.id, ws);
        this.sendToSocket(ws, {
          channel: "public",
          type: "room.snapshot",
          ts: new Date().toISOString(),
          payload: { room, members, online: this.onlineUsers(room.code), memberGames },
        });
        this.announcePresence(room.code);
      });
    });
  }

  onlineUsers(roomCode: string): string[] {
    return [...(this.rooms.get(roomCode.trim().toUpperCase())?.keys() ?? [])];
  }

  disconnectUser(roomCode: string, userId: string): void {
    for (const ws of this.rooms.get(roomCode.trim().toUpperCase())?.get(userId) ?? []) {
      ws.close(4003, "Removed from room");
    }
  }

  /** The user signed out: no tab of theirs may stay connected (and count as present). */
  disconnectEverywhere(userId: string): void {
    for (const roomMap of this.rooms.values()) {
      for (const ws of roomMap.get(userId) ?? []) ws.close(4001, "Signed out");
    }
  }

  private announcePresence(roomCode: string): void {
    this.broadcastPublic(roomCode, {
      type: "room.presence",
      payload: { online: this.onlineUsers(roomCode) },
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

    this.follow(ws);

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
      this.announcePresence(roomCode);
    });

    ws.on("error", (err) => {
      this.logger.warn("WebSocket client error", {
        roomCode,
        userId,
        reason: err.message,
      });
    });
  }

  private follow(ws: WebSocket): void {
    this.responsive.add(ws);
    ws.on("pong", () => this.responsive.add(ws));
    ws.on("message", (raw) => {
      this.responsive.add(ws);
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

  /** Drops connections of sleeping or vanished devices so presence stays truthful. */
  private checkHeartbeats(): void {
    for (const ws of this.wss.clients) {
      if (!this.responsive.has(ws)) {
        ws.terminate();
        continue;
      }
      this.responsive.delete(ws);
      ws.ping();
    }
  }

  private registerPlayerSocket(userId: string, ws: WebSocket): void {
    this.playerSockets.add(ws);
    this.follow(ws);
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

  /** Party-wide news for every room. */
  broadcastAll(event: PublicWsEvent): void {
    for (const roomCode of this.rooms.keys()) {
      this.broadcastPublic(roomCode, event);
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
    clearInterval(this.heartbeat);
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
