import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import Fastify, { type FastifyInstance } from "fastify";
import { AiHostService } from "./features/ai-host/application/aiHostService.js";
import type { LocalAnalystPort, LocalTtsPort } from "./features/ai-host/domain/ports.js";
import { ChatGptCliAdapter } from "./features/ai-host/infrastructure/chatGptCliAdapter.js";
import { CosyVoiceAdapter } from "./features/ai-host/infrastructure/cosyVoiceAdapter.js";
import { registerAiHostRoutes } from "./features/ai-host/interface/httpRoutes.js";
import { OidcService } from "./features/auth/application/oidcService.js";
import type { OidcAuthPort } from "./features/auth/domain/types.js";
import { OidcHttpClient } from "./features/auth/infrastructure/oidcHttpClient.js";
import { SqliteAuthStore } from "./features/auth/infrastructure/sqliteAuthStore.js";
import { createAuthMiddleware, registerAuthRoutes } from "./features/auth/interface/httpRoutes.js";
import { InvitationService } from "./features/invitations/application/invitationService.js";
import type { GeocodingPort } from "./features/invitations/domain/geocoding.js";
import { NominatimGeocodingClient } from "./features/invitations/infrastructure/nominatimClient.js";
import { SqliteInvitationStore } from "./features/invitations/infrastructure/sqliteInvitationStore.js";
import { registerInvitationRoutes } from "./features/invitations/interface/httpRoutes.js";
import { PartyGameService } from "./features/party-games/application/partyGameService.js";
import { SqliteGameStore } from "./features/party-games/infrastructure/sqliteGameStore.js";
import { registerPartyGameRoutes } from "./features/party-games/interface/httpRoutes.js";
import { PhotoWallService } from "./features/photo-wall/application/photoWallService.js";
import { SqlitePhotoStore } from "./features/photo-wall/infrastructure/sqlitePhotoStore.js";
import { registerPhotoWallRoutes } from "./features/photo-wall/interface/httpRoutes.js";
import { RealtimeHub } from "./features/realtime/wsHub.js";
import { RoomService } from "./features/rooms/application/roomService.js";
import { SqliteRoomStore } from "./features/rooms/infrastructure/sqliteRoomStore.js";
import { registerRoomRoutes } from "./features/rooms/interface/httpRoutes.js";
import { SetupService } from "./features/setup/application/setupService.js";
import { SqliteSettingsStore } from "./features/setup/infrastructure/sqliteSettingsStore.js";
import { registerSetupRoutes } from "./features/setup/interface/httpRoutes.js";
import { SpotifyJukeboxService } from "./features/spotify-jukebox/application/spotifyJukeboxService.js";
import type { SpotifyMetadataPort } from "./features/spotify-jukebox/domain/spotifyParser.js";
import { SpotifyOembedClient } from "./features/spotify-jukebox/infrastructure/spotifyOembedClient.js";
import { SqliteSpotifyStore } from "./features/spotify-jukebox/infrastructure/sqliteSpotifyStore.js";
import { registerSpotifyJukeboxRoutes } from "./features/spotify-jukebox/interface/httpRoutes.js";
import { loadConfig, type AppConfig } from "./framework/config.js";
import { CURRENT_SCHEMA_VERSION, openDatabase } from "./framework/database.js";
import { LifecycleManager } from "./framework/lifecycle.js";
import { createLogger, type Logger } from "./framework/logger.js";

export interface AppDependencies {
  config?: AppConfig | undefined;
  logger?: Logger | undefined;
  db?: DatabaseSync | undefined;
  oidcPort?: OidcAuthPort | undefined;
  geocodingPort?: GeocodingPort | undefined;
  ttsPort?: LocalTtsPort | undefined;
  analystPort?: LocalAnalystPort | undefined;
  spotifyMetadataPort?: SpotifyMetadataPort | undefined;
  staticDir?: string | undefined;
}

export interface BuiltApp {
  fastify: FastifyInstance;
  config: AppConfig;
  db: DatabaseSync;
  realtimeHub: RealtimeHub;
  lifecycle: LifecycleManager;
  aiHostService: AiHostService;
}

const MIME_BY_EXT: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

export function createApp(deps: AppDependencies = {}): BuiltApp {
  const logger = deps.logger ?? createLogger("owo-birthday-party");
  const config = deps.config ?? loadConfig(undefined, logger);
  const db = deps.db ?? openDatabase(config.databasePath);
  const lifecycle = new LifecycleManager(logger);

  lifecycle.register({
    name: "sqlite-database",
    close: () => {
      db.close();
    },
  });

  const authStore = new SqliteAuthStore(db);
  const settingsStore = new SqliteSettingsStore(db);
  const setupService = new SetupService(settingsStore, authStore);

  const oidcPort = deps.oidcPort ?? new OidcHttpClient(config);
  const oidcService = new OidcService(config, authStore, oidcPort, logger, settingsStore);
  const authMiddleware = createAuthMiddleware(config, oidcService);

  const invitationStore = new SqliteInvitationStore(db);
  const invitationService = new InvitationService(config, invitationStore, authStore);
  const geocodingPort = deps.geocodingPort ?? new NominatimGeocodingClient(logger);

  const roomStore = new SqliteRoomStore(db);
  const roomService = new RoomService(roomStore);

  const realtimeHub = new RealtimeHub(logger);
  lifecycle.register({
    name: "websocket-hub",
    close: () => realtimeHub.close(),
  });

  const ttsPort = deps.ttsPort ?? new CosyVoiceAdapter(config, logger);
  const analystPort = deps.analystPort ?? new ChatGptCliAdapter(config, logger);
  const aiHostService = new AiHostService(config, ttsPort, analystPort);

  const photoStore = new SqlitePhotoStore(db);
  const photoWallService = new PhotoWallService(config, photoStore, roomStore, realtimeHub);
  const gameStore = new SqliteGameStore(db);
  const partyGameService = new PartyGameService(gameStore, roomStore, realtimeHub, aiHostService);
  const spotifyStore = new SqliteSpotifyStore(db);
  const spotifyMetadataPort = deps.spotifyMetadataPort ?? new SpotifyOembedClient(logger);
  const spotifyJukeboxService = new SpotifyJukeboxService(
    spotifyStore,
    roomStore,
    spotifyMetadataPort,
    realtimeHub
  );

  const fastify = Fastify({
    logger: false,
    trustProxy: config.trustProxy,
    bodyLimit: Math.max(2 * 1024 * 1024, config.maxPhotoSizeMb * 1024 * 1024 * 2),
  });
  lifecycle.register({
    name: "fastify-server",
    close: () => fastify.close(),
  });

  fastify.setErrorHandler(async (error, request, reply) => {
    logger.error("Unhandled request error", {
      method: request.method,
      url: request.url,
      reason: error instanceof Error ? error.message : String(error),
    });
    if (reply.sent) {
      return;
    }
    return reply.code(500).send({
      ok: false,
      error: {
        code: "INTERNAL_ERROR",
        messageKey: "common.errorGeneric",
        message: "Internal server error",
      },
    });
  });

  fastify.get("/api/healthz", async () => ({
    ok: true,
    data: {
      status: "ok",
      schemaVersion: CURRENT_SCHEMA_VERSION,
      timestampUtc: new Date().toISOString(),
    },
  }));

  fastify.get("/api/network/lan-info", { preHandler: authMiddleware.requireAuth }, async () => {
    const ifaces = os.networkInterfaces();
    const portPart = config.port && config.port !== 80 && config.port !== 443 ? `:${config.port}` : "";
    const lanOrigins: string[] = [];
    for (const entries of Object.values(ifaces)) {
      if (!entries) continue;
      for (const info of entries) {
        if (info.family === "IPv4" && !info.internal) {
          lanOrigins.push(`http://${info.address}${portPart}`);
        }
      }
    }
    return {
      ok: true,
      data: {
        lanOrigins,
        publicServerUrl: config.publicServerUrl,
      },
    };
  });

  registerSetupRoutes(fastify, setupService, authMiddleware);
  registerAuthRoutes(fastify, config, oidcService, authMiddleware);
  registerInvitationRoutes(fastify, invitationService, authMiddleware, geocodingPort);
  registerRoomRoutes(fastify, roomService, authMiddleware, realtimeHub, settingsStore);
  registerPhotoWallRoutes(fastify, photoWallService, authMiddleware);
  registerPartyGameRoutes(fastify, partyGameService, authMiddleware);
  registerSpotifyJukeboxRoutes(fastify, spotifyJukeboxService, authMiddleware);
  registerAiHostRoutes(fastify, aiHostService, authMiddleware);

  realtimeHub.attachToServer(fastify.server, authMiddleware, roomService);

  const staticRoot = path.resolve(deps.staticDir ?? path.resolve(process.cwd(), "dist"));
  const indexHtmlPath = path.join(staticRoot, "index.html");

  fastify.setNotFoundHandler(async (request, reply) => {
    if (request.url.startsWith("/api/") || request.url.startsWith("/ws")) {
      return reply.code(404).send({
        ok: false,
        error: {
          code: "NOT_FOUND",
          messageKey: "common.notFound",
          message: "Route not found",
        },
      });
    }

    if (!fs.existsSync(indexHtmlPath)) {
      return reply.code(404).send({
        ok: false,
        error: {
          code: "NOT_FOUND",
          messageKey: "common.clientNotBuilt",
          message: "Frontend build not found; run Vite dev server or npm run build",
        },
      });
    }

    const reqPath = request.url.split("?")[0] ?? "/";
    const cleanRel = reqPath.replace(/^\/+/, "");
    const candidate = path.resolve(staticRoot, cleanRel);

    if (
      cleanRel &&
      candidate.startsWith(staticRoot + path.sep) &&
      fs.existsSync(candidate) &&
      fs.statSync(candidate).isFile()
    ) {
      const ext = path.extname(candidate).toLowerCase();
      reply.type(MIME_BY_EXT[ext] ?? "application/octet-stream");
      return reply.send(fs.readFileSync(candidate));
    }

    reply.type("text/html; charset=utf-8");
    return reply.send(fs.readFileSync(indexHtmlPath, "utf8"));
  });

  return {
    fastify,
    config,
    db,
    realtimeHub,
    lifecycle,
    aiHostService,
  };
}
