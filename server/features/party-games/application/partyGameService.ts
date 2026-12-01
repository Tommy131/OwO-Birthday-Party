import fs from "node:fs";
import path from "node:path";
import { appError, err, ok, type Result } from "../../../framework/result.js";
import type { AiHostService } from "../../ai-host/application/aiHostService.js";
import type { AuthUser, SupportedLocale } from "../../auth/domain/types.js";
import type { RealtimeHub } from "../../realtime/wsHub.js";
import type { SqliteRoomStore } from "../../rooms/infrastructure/sqliteRoomStore.js";
import {
  createServerUndercover,
  createServerWerewolf,
  sanitizeGameStateForViewer,
  stepServerUndercover,
  stepServerWerewolf,
  type GameKind,
  type MissionCardRecord,
  type SanitizedGameResponse,
  type ServerGameState,
  type TriviaQuestionRecord,
  type WordPair,
} from "../domain/gameEngine.js";
import type { SqliteGameStore } from "../infrastructure/sqliteGameStore.js";

function loadUndercoverWordPairs(): WordPair[] {
  const jsonPath = path.resolve(process.cwd(), "data/games/undercover-words.json");
  if (fs.existsSync(jsonPath)) {
    const raw = JSON.parse(fs.readFileSync(jsonPath, "utf8")) as { pairs?: WordPair[] };
    if (raw.pairs && raw.pairs.length > 0) {
      return raw.pairs;
    }
  }
  return [
    {
      id: "boba-latte",
      category: "food",
      civilian: { en: "Bubble Tea", "zh-CN": "珍珠奶茶", de: "Bubble Tea", id: "Teh Boba" },
      undercover: { en: "Iced Latte", "zh-CN": "冰拿铁", de: "Eislatte", id: "Es Latte" },
    },
  ];
}

function loadMissionsCatalog(): MissionCardRecord[] {
  const jsonPath = path.resolve(process.cwd(), "data/games/missions.json");
  if (fs.existsSync(jsonPath)) {
    const raw = JSON.parse(fs.readFileSync(jsonPath, "utf8")) as { missions?: MissionCardRecord[] };
    if (raw.missions && raw.missions.length > 0) {
      return raw.missions;
    }
  }
  return [
    {
      id: "mis-1",
      title: {
        en: "Four-Language Cheers",
        "zh-CN": "跨语干杯挑战",
        de: "Vier-Sprachen-Prost",
        id: "Tantangan Bersulang 4 Bahasa",
      },
      detail: {
        en: "Say 'Cheers!' in a friend's native language and snap a Polaroid together.",
        "zh-CN": "找一位母语不同的朋友教你用他的语言说“干杯”，并一起拍一张拍立得！",
        de: "Lerne 'Prost!' in einer anderen Muttersprache und macht ein Polaroid.",
        id: "Pelajari kata 'Bersulang!' dalam bahasa teman lain dan foto Polaroid bareng.",
      },
      points: 20,
    },
  ];
}

function loadTriviaCatalog(): TriviaQuestionRecord[] {
  const jsonPath = path.resolve(process.cwd(), "data/games/trivia.json");
  if (fs.existsSync(jsonPath)) {
    const raw = JSON.parse(fs.readFileSync(jsonPath, "utf8")) as {
      questions?: TriviaQuestionRecord[];
    };
    if (raw.questions && raw.questions.length > 0) {
      return raw.questions;
    }
  }
  return [
    {
      id: "triv-1",
      question: {
        en: "How many native languages are supported in OwO Birthday Party?",
        "zh-CN": "本派对应用支持多少种界面语言？",
        de: "Wie viele Sprachen unterstützt die App?",
        id: "Berapa bahasa yang didukung di aplikasi pesta ini?",
      },
      options: {
        en: ["2", "3", "4 (DE/EN/ZH/ID)", "1"],
        "zh-CN": ["2 种", "3 种", "4 种（德/英/中/印尼）", "1 种"],
        de: ["2", "3", "4 (DE/EN/ZH/ID)", "1"],
        id: ["2", "3", "4 (DE/EN/ZH/ID)", "1"],
      },
      correctIndex: 2,
      funFact: {
        en: "German, English, Chinese, and Indonesian!",
        "zh-CN": "德语、英语、中文和印尼语全部实时切换！",
        de: "Deutsch, Englisch, Chinesisch und Indonesisch!",
        id: "Jerman, Inggris, Mandarin, dan Indonesia!",
      },
    },
  ];
}

export class PartyGameService {
  private readonly wordPairs: WordPair[];

  constructor(
    private readonly gameStore: SqliteGameStore,
    private readonly roomStore: SqliteRoomStore,
    private readonly realtimeHub: RealtimeHub,
    private readonly aiHostService: AiHostService
  ) {
    this.wordPairs = loadUndercoverWordPairs();
  }

  private ensureRoom(user: AuthUser, roomCode: string) {
    const room = this.roomStore.findByCode(roomCode);
    if (!room) {
      return err(appError("NOT_FOUND", "rooms.notFound", "Room not found", 404));
    }
    this.roomStore.addMember(room.id, user.id);
    return ok({
      room,
      members: this.roomStore.listMembers(room.id),
    });
  }

  private pushPrivateRoleSnapshots(roomCode: string, activeGame: GameKind, state: ServerGameState): void {
    if (state.kind === "werewolf") {
      for (const p of state.players) {
        this.realtimeHub.sendPrivate(roomCode, p.userId, {
          type: "game.private.role",
          payload: { activeGame, role: p.role, seat: p.seat },
        });
      }
    } else if (state.kind === "undercover") {
      for (const p of state.players) {
        this.realtimeHub.sendPrivate(roomCode, p.userId, {
          type: "game.private.role",
          payload: {
            activeGame,
            role: p.role,
            word: p.role === "undercover" ? state.wordPair.undercover : state.wordPair.civilian,
          },
        });
      }
    }
  }

  private pushPrivateWakeIfNeeded(roomCode: string, state: ServerGameState): void {
    if (state.kind !== "werewolf") {
      return;
    }
    let targetRole: "guard" | "werewolf" | "seer" | "witch" | null = null;
    if (state.phase === "night_guard") targetRole = "guard";
    else if (state.phase === "night_wolf") targetRole = "werewolf";
    else if (state.phase === "night_seer") targetRole = "seer";
    else if (state.phase === "night_witch") targetRole = "witch";

    if (!targetRole) {
      return;
    }
    for (const p of state.players) {
      if (p.alive && p.role === targetRole) {
        this.realtimeHub.sendPrivate(roomCode, p.userId, {
          type: "game.private.wake",
          payload: { phase: state.phase, role: targetRole },
        });
      }
    }
  }

  getGameView(user: AuthUser, roomCode: string, requestedGodView = false): Result<SanitizedGameResponse> {
    const roomRes = this.ensureRoom(user, roomCode);
    if (!roomRes.ok) return roomRes;
    const saved = this.gameStore.getSession(roomRes.data.room.id);
    const allowGodView = requestedGodView && user.role === "host";
    return ok(
      sanitizeGameStateForViewer(
        saved?.activeGame ?? null,
        saved?.startedAt ?? null,
        saved?.state ?? null,
        user.id,
        allowGodView
      )
    );
  }

  startGame(
    user: AuthUser,
    roomCode: string,
    game: GameKind,
    requestedGodView = false
  ): Result<SanitizedGameResponse> {
    const roomRes = this.ensureRoom(user, roomCode);
    if (!roomRes.ok) return roomRes;
    const { room, members } = roomRes.data;
    const existing = this.gameStore.getSession(room.id);
    if (existing?.activeGame) {
      return err(
        appError(
          "CONFLICT",
          "games.alreadyActive",
          `Only one game may run at a time (${existing.activeGame} active)`,
          409
        )
      );
    }

    let nextState: ServerGameState;
    if (game === "werewolf") {
      nextState = createServerWerewolf(members, Date.now());
    } else if (game === "undercover") {
      const pair = this.wordPairs[Math.floor(Date.now() / 1000) % this.wordPairs.length]!;
      nextState = createServerUndercover(members, pair, Date.now());
    } else if (game === "missions") {
      nextState = { kind: "missions", claimedByUser: {} };
    } else {
      nextState = { kind: "trivia", answersByUser: {} };
    }

    const startedAt = new Date().toISOString();
    this.gameStore.saveSession(room.id, game, startedAt, nextState);
    this.realtimeHub.broadcastPublic(room.code, {
      type: "game.state.updated",
      payload: { activeGame: game, startedAt },
    });
    this.pushPrivateRoleSnapshots(room.code, game, nextState);
    this.pushPrivateWakeIfNeeded(room.code, nextState);

    const allowGodView = requestedGodView && user.role === "host";
    return ok(sanitizeGameStateForViewer(game, startedAt, nextState, user.id, allowGodView));
  }

  stepGame(
    user: AuthUser,
    roomCode: string,
    input: { targetUserId?: string | undefined; clue?: string | undefined; godView?: boolean | undefined }
  ): Result<SanitizedGameResponse> {
    const roomRes = this.ensureRoom(user, roomCode);
    if (!roomRes.ok) return roomRes;
    const { room } = roomRes.data;
    const saved = this.gameStore.getSession(room.id);
    if (!saved?.activeGame || !saved.state) {
      return err(appError("CONFLICT", "games.noneActive", "No active game in this room", 409));
    }

    let nextState = saved.state;
    if (saved.state.kind === "werewolf") {
      nextState = stepServerWerewolf(saved.state, input.targetUserId);
    } else if (saved.state.kind === "undercover") {
      nextState = stepServerUndercover(saved.state, user.id, input.clue, input.targetUserId);
    }

    this.gameStore.saveSession(room.id, saved.activeGame, saved.startedAt, nextState);
    this.realtimeHub.broadcastPublic(room.code, {
      type: "game.state.updated",
      payload: { activeGame: saved.activeGame, startedAt: saved.startedAt },
    });
    this.pushPrivateWakeIfNeeded(room.code, nextState);
    const allowGodView = Boolean(input.godView && user.role === "host");
    return ok(
      sanitizeGameStateForViewer(saved.activeGame, saved.startedAt, nextState, user.id, allowGodView)
    );
  }

  endGame(user: AuthUser, roomCode: string): Result<SanitizedGameResponse> {
    const roomRes = this.ensureRoom(user, roomCode);
    if (!roomRes.ok) return roomRes;
    const { room } = roomRes.data;
    this.gameStore.saveSession(room.id, null, null, null);
    this.realtimeHub.broadcastPublic(room.code, {
      type: "game.state.updated",
      payload: { activeGame: null, startedAt: null },
    });
    return ok(sanitizeGameStateForViewer(null, null, null, user.id));
  }

  toggleMission(user: AuthUser, roomCode: string, missionId: string): Result<SanitizedGameResponse> {
    const roomRes = this.ensureRoom(user, roomCode);
    if (!roomRes.ok) return roomRes;
    const { room } = roomRes.data;
    const saved = this.gameStore.getSession(room.id);
    if (saved?.activeGame !== "missions" || saved.state?.kind !== "missions") {
      return err(appError("CONFLICT", "games.missionsNotActive", "Missions mode is not active", 409));
    }
    const current = saved.state.claimedByUser[user.id] ?? [];
    const nextUserMissions = current.includes(missionId)
      ? current.filter((m) => m !== missionId)
      : [...current, missionId];
    const nextState: ServerGameState = {
      kind: "missions",
      claimedByUser: {
        ...saved.state.claimedByUser,
        [user.id]: nextUserMissions,
      },
    };
    this.gameStore.saveSession(room.id, "missions", saved.startedAt, nextState);
    this.realtimeHub.broadcastPublic(room.code, {
      type: "game.state.updated",
      payload: { activeGame: "missions" },
    });
    return ok(sanitizeGameStateForViewer("missions", saved.startedAt, nextState, user.id));
  }

  submitTriviaAnswer(
    user: AuthUser,
    roomCode: string,
    questionId: string,
    optionIndex: number
  ): Result<SanitizedGameResponse> {
    const roomRes = this.ensureRoom(user, roomCode);
    if (!roomRes.ok) return roomRes;
    const { room } = roomRes.data;
    const saved = this.gameStore.getSession(room.id);
    if (saved?.activeGame !== "trivia" || saved.state?.kind !== "trivia") {
      return err(appError("CONFLICT", "games.triviaNotActive", "Trivia mode is not active", 409));
    }
    const existingUserAnswers = saved.state.answersByUser[user.id] ?? {};
    const nextState: ServerGameState = {
      kind: "trivia",
      answersByUser: {
        ...saved.state.answersByUser,
        [user.id]: {
          ...existingUserAnswers,
          [questionId]: optionIndex,
        },
      },
    };
    this.gameStore.saveSession(room.id, "trivia", saved.startedAt, nextState);
    this.realtimeHub.broadcastPublic(room.code, {
      type: "game.state.updated",
      payload: { activeGame: "trivia" },
    });
    return ok(sanitizeGameStateForViewer("trivia", saved.startedAt, nextState, user.id));
  }

  getCatalog(
    user: AuthUser,
    roomCode: string
  ): Result<{
    missions: MissionCardRecord[];
    trivia: TriviaQuestionRecord[];
    undercoverWordCount: number;
  }> {
    const roomRes = this.ensureRoom(user, roomCode);
    if (!roomRes.ok) return roomRes;
    return ok({
      missions: loadMissionsCatalog(),
      trivia: loadTriviaCatalog(),
      undercoverWordCount: this.wordPairs.length,
    });
  }

  async generateBattleReport(
    user: AuthUser,
    roomCode: string,
    locale?: SupportedLocale
  ): Promise<Result<{ text: string; source: "chatgpt-cli" | "template-fallback"; locale: SupportedLocale }>> {
    const roomRes = this.ensureRoom(user, roomCode);
    if (!roomRes.ok) return roomRes;
    const { room } = roomRes.data;
    const saved = this.gameStore.getSession(room.id);
    if (!saved?.activeGame || (saved.activeGame !== "werewolf" && saved.activeGame !== "undercover")) {
      return err(appError("CONFLICT", "games.noReportGame", "Start Werewolf or Undercover for a battle report", 409));
    }
    const targetLocale = locale ?? user.preferredLocale;
    if (saved.state?.kind === "werewolf") {
      const aliveCount = saved.state.players.filter((p) => p.alive).length;
      const eliminatedNames = saved.state.players.filter((p) => !p.alive).map((p) => p.name);
      const { narration } = await this.aiHostService.narrateAndSpeak({
        gameType: "werewolf",
        phase: saved.state.phase,
        roundNumber: saved.state.round,
        aliveCount,
        eliminatedNames,
        locale: targetLocale,
      });
      return ok(narration);
    }
    if (saved.state?.kind === "undercover") {
      const aliveCount = saved.state.players.filter((p) => p.alive).length;
      const eliminatedNames = saved.state.players.filter((p) => !p.alive).map((p) => p.name);
      const { narration } = await this.aiHostService.narrateAndSpeak({
        gameType: "undercover",
        phase: saved.state.phase,
        roundNumber: saved.state.round,
        aliveCount,
        eliminatedNames,
        locale: targetLocale,
      });
      return ok(narration);
    }
    return err(appError("INTERNAL_ERROR", "common.errorGeneric", "Invalid game session", 500));
  }
}
