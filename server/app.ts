import { registerAvatarRoutes, type AvatarFetch } from "./features/auth/interface/avatarRoutes.js";
import { originOf } from "./features/auth/domain/avatar.js";
import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import Fastify, { type FastifyInstance } from "fastify";
import { AiHostService } from "./features/ai-host/application/aiHostService.js";
import { VoiceService } from "./features/ai-host/application/voiceService.js";
import { VoiceClipStore } from "./features/ai-host/infrastructure/voiceClipStore.js";
import { registerVoiceRoutes } from "./features/ai-host/interface/voiceRoutes.js";
import { loadDictionaries } from "./framework/localeText.js";
import { playerLimits } from "./features/party-games/domain/session.js";
import { GAME_KINDS } from "../src/domain/gameViews.js";
import type { LocalAnalystPort, LocalTtsPort } from "./features/ai-host/domain/ports.js";
import { CosyVoiceAdapter } from "./features/ai-host/infrastructure/cosyVoiceAdapter.js";
import { LocalLlmAdapter } from "./features/ai-host/infrastructure/localLlmAdapter.js";
import { registerAiHostRoutes } from "./features/ai-host/interface/httpRoutes.js";
import { OidcService } from "./features/auth/application/oidcService.js";
import type { OidcAuthPort } from "./features/auth/domain/types.js";
import { OidcHttpClient } from "./features/auth/infrastructure/oidcHttpClient.js";
import { SqliteAuthStore } from "./features/auth/infrastructure/sqliteAuthStore.js";
import { createAuthMiddleware, registerAuthRoutes } from "./features/auth/interface/httpRoutes.js";
import { injectShareHead, previewLocale, renderShareHead } from "./features/invitations/domain/shareCard.js";
import type { EnvFactory } from "./features/party-games/application/partyGameService.js";
import { ScreenService } from "./features/screen/application/screenService.js";
import { registerScreenRoutes } from "./features/screen/interface/httpRoutes.js";
import { LyricsService } from "./features/spotify/application/lyricsService.js";
import { SongRequestService } from "./features/spotify/application/songRequestService.js";
import { LrclibClient, type LyricsPort } from "./features/spotify/infrastructure/lrclibClient.js";
import { SpotifyService } from "./features/spotify/application/spotifyService.js";
import { SpotifyClient, type SpotifyPort } from "./features/spotify/infrastructure/spotifyClient.js";
import { SpotifyCredentialsStore } from "./features/spotify/infrastructure/spotifyCredentialsStore.js";
import { SpotifyLinkStore } from "./features/spotify/infrastructure/spotifyLinkStore.js";
import { registerSpotifyRoutes } from "./features/spotify/interface/httpRoutes.js";
import { AccessService } from "./features/access/application/accessService.js";
import { registerAccessGuard, registerAccessRoutes } from "./features/access/interface/httpRoutes.js";
import { InvitationService } from "./features/invitations/application/invitationService.js";
import type { GeocodingPort } from "./features/invitations/domain/geocoding.js";
import { NominatimGeocodingClient } from "./features/invitations/infrastructure/nominatimClient.js";
import { SqliteInvitationStore } from "./features/invitations/infrastructure/sqliteInvitationStore.js";
import { registerInvitationRoutes } from "./features/invitations/interface/httpRoutes.js";
import { PartyGameService } from "./features/party-games/application/partyGameService.js";
import { loadGameContent } from "./features/party-games/infrastructure/gameContentLoader.js";
import { SqliteGameStore } from "./features/party-games/infrastructure/sqliteGameStore.js";
import { registerPartyGameRoutes } from "./features/party-games/interface/httpRoutes.js";
import { QuizBankService } from "./features/party-games/application/quizBankService.js";
import { SqliteQuizStore } from "./features/party-games/infrastructure/sqliteQuizStore.js";
import { registerQuizRoutes } from "./features/party-games/interface/quizRoutes.js";
import { ArtworkService } from "./features/artworks/application/artworkService.js";
import { SqliteArtworkStore } from "./features/artworks/infrastructure/sqliteArtworkStore.js";
import { registerArtworkRoutes } from "./features/artworks/interface/httpRoutes.js";
import { FeedbackService } from "./features/feedback/application/feedbackService.js";
import { loadFeedbackQuestions } from "./features/feedback/infrastructure/questionLoader.js";
import { SqliteFeedbackStore } from "./features/feedback/infrastructure/sqliteFeedbackStore.js";
import { GuestWifiService } from "./features/guest-wifi/application/guestWifiService.js";
import { registerGuestWifiRoutes } from "./features/guest-wifi/interface/httpRoutes.js";
import { registerFeedbackRoutes } from "./features/feedback/interface/httpRoutes.js";
import { PhotoWallService } from "./features/photo-wall/application/photoWallService.js";
import { SqlitePhotoStore } from "./features/photo-wall/infrastructure/sqlitePhotoStore.js";
import { registerPhotoWallRoutes } from "./features/photo-wall/interface/httpRoutes.js";
import { PartyPlayerService } from "./features/party-player/application/partyPlayerService.js";
import { SqlitePlayerStore } from "./features/party-player/infrastructure/sqlitePlayerStore.js";
import { registerPartyPlayerRoutes } from "./features/party-player/interface/httpRoutes.js";
import { RealtimeHub } from "./features/realtime/wsHub.js";
import { RoomService } from "./features/rooms/application/roomService.js";
import { SqliteRoomStore } from "./features/rooms/infrastructure/sqliteRoomStore.js";
import { registerRoomRoutes } from "./features/rooms/interface/httpRoutes.js";
import { SetupService } from "./features/setup/application/setupService.js";
import { SqliteSettingsStore } from "./features/setup/infrastructure/sqliteSettingsStore.js";
import { registerCountdownRoutes } from "./features/setup/interface/countdownRoutes.js";
import { registerSetupRoutes } from "./features/setup/interface/httpRoutes.js";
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
  spotifyPort?: SpotifyPort | undefined;
  lyricsPort?: LyricsPort | undefined;
  analystPort?: LocalAnalystPort | undefined;
  staticDir?: string | undefined;
  /** Clock and dice of the games; tests use it to skip waiting. */
  gameEnv?: EnvFactory | undefined;
  /** How avatars on the SSO host are fetched; tests replace it. */
  avatarFetch?: AvatarFetch | undefined;
}

export interface BuiltApp {
  fastify: FastifyInstance;
  config: AppConfig;
  db: DatabaseSync;
  realtimeHub: RealtimeHub;
  lifecycle: LifecycleManager;
  aiHostService: AiHostService;
  partyGameService: PartyGameService;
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
  const geocodingPort = deps.geocodingPort ?? new NominatimGeocodingClient(logger);
  const invitationService = new InvitationService(config, invitationStore, authStore, geocodingPort);

  const gameStore = new SqliteGameStore(db);
  const issuerOrigin = originOf(config.oidcIssuerUrl);
  const roomStore = new SqliteRoomStore(db, issuerOrigin);
  const roomService = new RoomService(
    roomStore,
    (roomId) => gameStore.listMemberActiveGames(roomId),
    (userId) => settingsStore.getScreenUserId() === userId
  );

  const realtimeHub = new RealtimeHub(logger);
  lifecycle.register({
    name: "websocket-hub",
    close: () => realtimeHub.close(),
  });

  const ttsPort = deps.ttsPort ?? new CosyVoiceAdapter(config, logger);
  const analystPort = deps.analystPort ?? new LocalLlmAdapter(config, logger);
  const aiHostService = new AiHostService(config, ttsPort, analystPort);

  const photoStore = new SqlitePhotoStore(db);
  const photoWallService = new PhotoWallService(
    config,
    photoStore,
    roomStore,
    realtimeHub,
    aiHostService,
    logger
  );
  lifecycle.register({
    name: "photo-translations",
    close: () => photoWallService.settleTranslations(),
  });
  // Fail at startup, not in the middle of the party, if the game data is broken.
  loadGameContent();
  const artworkStore = new SqliteArtworkStore(db);
  const artworkService = new ArtworkService(config, artworkStore, roomStore, realtimeHub, logger);
  const quizBank = new QuizBankService(new SqliteQuizStore(db, logger), logger);
  // The host's own questions replace the example ones shipped in data/games.
  const gameContent = () => {
    const content = loadGameContent();
    const own = quizBank.playable();
    return own.length > 0 ? { ...content, trivia: own } : content;
  };
  const partyGameService = new PartyGameService(
    gameStore,
    roomStore,
    settingsStore,
    realtimeHub,
    aiHostService,
    gameContent,
    deps.gameEnv,
    undefined,
    artworkService
  );
  const dictionaries = loadDictionaries();
  const voiceService = new VoiceService({
    tts: ttsPort,
    store: new VoiceClipStore(path.join(path.dirname(config.databasePath), "voice")),
    dictionaries: () => dictionaries,
    content: () => {
      const content = gameContent();
      return {
        triviaQuestions: content.trivia.map((q) => q.question),
        coDrawThemes: content.coDrawThemes.map((theme) => theme.title),
      };
    },
    limits: () => {
      const content = loadGameContent();
      return GAME_KINDS.map((kind) => ({ kind, ...playerLimits(kind, content) }));
    },
    logger,
    waitMs: config.cosyVoiceTimeoutMs,
  });
  partyGameService.attachVoice(voiceService);
  lifecycle.register({ name: "voice", close: () => voiceService.close() });
  const gameSweep = setInterval(() => partyGameService.sweep(), 1000);
  gameSweep.unref();
  authStore.purgeExpired();
  const authSweep = setInterval(() => authStore.purgeExpired(), 60 * 60 * 1000);
  authSweep.unref();
  lifecycle.register({
    name: "timers",
    close: () => {
      clearInterval(gameSweep);
      clearInterval(authSweep);
    },
  });
  const partyPlayerService = new PartyPlayerService(config, new SqlitePlayerStore(db), realtimeHub);
  const speakerSweep = setInterval(() => partyPlayerService.sweep(), 5000);
  speakerSweep.unref();
  lifecycle.register({
    name: "party-player-sweep",
    close: () => clearInterval(speakerSweep),
  });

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
    const status = (error as { statusCode?: number }).statusCode;
    // Request errors raised by Fastify itself (body too large, unsupported type) keep their status.
    if (status !== undefined && status >= 400 && status < 500 && !reply.sent) {
      return reply.code(status).send({
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          messageKey: status === 413 ? "common.fileTooLarge" : "common.errorGeneric",
          message: status === 413 ? "Request is too large" : "Invalid request",
        },
      });
    }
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

  const accessService = new AccessService(invitationStore, settingsStore, authStore);
  // Hooks only reach routes registered after them.
  registerAccessGuard(fastify, accessService, authMiddleware);
  registerAccessRoutes(fastify, accessService, authMiddleware);
  const spotifyCredentials = new SpotifyCredentialsStore(db, config.sessionSecret, {
    clientId: config.spotifyClientId,
    clientSecret: config.spotifyClientSecret,
  });
  const spotifyService = new SpotifyService({
    client: deps.spotifyPort ?? new SpotifyClient(() => spotifyCredentials.current()),
    store: new SpotifyLinkStore(db, config.sessionSecret),
    credentials: spotifyCredentials,
    redirectUri: `${config.appBaseUrl}/api/spotify/callback`,
    logger,
  });
  registerSpotifyRoutes(
    fastify,
    spotifyService,
    new LyricsService(deps.lyricsPort ?? new LrclibClient(), logger),
    new SongRequestService(spotifyService, () => screenService.state().requests),
    accessService,
    authMiddleware
  );
  const screenService: ScreenService = new ScreenService(
    settingsStore,
    authStore,
    realtimeHub,
    Date.now,
    () => spotifyService.nowPlaying(),
    () => spotifyService.status().canQueue
  );
  // Spotify is only asked while somebody is watching.
  const screenSweep = setInterval(() => {
    if (screenService.isWatched()) {
      void spotifyService.poll().then(() => screenService.sweep());
    } else {
      screenService.sweep();
    }
  }, 5000);
  screenSweep.unref();
  lifecycle.register({ name: "screen-sweep", close: () => clearInterval(screenSweep) });
  registerScreenRoutes(fastify, screenService, accessService, authMiddleware);
  registerSetupRoutes(fastify, setupService, authMiddleware);
  registerCountdownRoutes(fastify, settingsStore, authMiddleware, realtimeHub);
  registerAuthRoutes(fastify, config, oidcService, authMiddleware, (userId) =>
    realtimeHub.disconnectEverywhere(userId)
  );
  registerAvatarRoutes(fastify, authStore, authMiddleware, issuerOrigin, deps.avatarFetch);
  registerInvitationRoutes(fastify, invitationService, authMiddleware, geocodingPort);
  registerRoomRoutes(fastify, roomService, authMiddleware, realtimeHub, settingsStore, {
    onClosed: (room) => partyGameService.releaseRoom(room.id),
    onMemberRemoved: (room, userId) => partyGameService.releaseMember(room.id, room.code, userId),
  });
  registerFeedbackRoutes(
    fastify,
    new FeedbackService(new SqliteFeedbackStore(db), settingsStore, loadFeedbackQuestions()),
    authMiddleware
  );
  registerPhotoWallRoutes(fastify, photoWallService, authMiddleware);
  registerPartyGameRoutes(fastify, partyGameService, authMiddleware);
  registerArtworkRoutes(fastify, artworkService, authMiddleware);
  registerQuizRoutes(fastify, quizBank, authMiddleware);
  registerGuestWifiRoutes(
    fastify,
    new GuestWifiService(config.mediaUploadDir, config.maxPhotoSizeMb * 1024 * 1024),
    authMiddleware,
    realtimeHub
  );
  registerPartyPlayerRoutes(fastify, config, partyPlayerService, authMiddleware);
  registerAiHostRoutes(fastify, aiHostService, authMiddleware);
  registerVoiceRoutes(
    fastify,
    voiceService,
    (user, roomCode, gameId) => {
      const found = partyGameService.getGame(user, roomCode, { audience: true, gameId });
      return found.ok ? { ok: true, data: found.data.game } : found;
    },
    authMiddleware
  );

  realtimeHub.attachToServer(fastify.server, authMiddleware, roomService, config.appBaseUrl);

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
    const index = fs.readFileSync(indexHtmlPath, "utf8");
    // Link previews: crawlers read the head without running the app.
    const invite = /^\/invite\/([A-Za-z0-9_-]+)\/?$/.exec(reqPath);
    if (invite) {
      const query = request.query as { lang?: string };
      const locale = previewLocale(query.lang, request.headers["accept-language"]);
      const found = invitationService.getPublicInvitation(invite[1]!, null, locale);
      if (found.ok && found.data.view.isActive && !found.data.view.isExpired) {
        return reply.send(
          injectShareHead(index, renderShareHead(found.data.view, locale, config.appBaseUrl))
        );
      }
    }
    return reply.send(index);
  });

  return {
    fastify,
    config,
    db,
    realtimeHub,
    lifecycle,
    aiHostService,
    partyGameService,
  };
}
