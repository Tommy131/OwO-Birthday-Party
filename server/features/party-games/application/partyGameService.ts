import { randomInt, randomUUID } from "node:crypto";
import type {
  GameAction,
  GameEnvelope,
  GameKind,
  GameSlot,
  GameView,
} from "../../../../src/domain/gameViews.js";
import { GAME_KINDS, slotFor } from "../../../../src/domain/gameViews.js";
import type { GameControlPolicy } from "../../../../src/domain/types.js";
import { appError, err, ok, type Result } from "../../../framework/result.js";
import type { AiHostService } from "../../ai-host/application/aiHostService.js";
import type { AuthUser, SupportedLocale } from "../../auth/domain/types.js";
import type { RealtimeHub } from "../../realtime/wsHub.js";
import { resolveRoomAccess } from "../../rooms/application/roomAccess.js";
import type { RoomEntity } from "../../rooms/domain/room.js";
import type { SqliteRoomStore } from "../../rooms/infrastructure/sqliteRoomStore.js";
import type { SqliteSettingsStore } from "../../setup/infrastructure/sqliteSettingsStore.js";
import type { ActionError, EngineEnv } from "../domain/common.js";
import {
  advanceEngine,
  applyEngineAction,
  leaveSeat,
  openLobby,
  playerLimits,
  setOptions,
  startSession,
  takeSeat,
  withEngine,
  type EngineState,
  type GameContent,
  type GameSession,
  type SessionError,
  type SessionResult,
} from "../domain/session.js";
import { projectGame } from "../domain/views.js";
import { actorsFor, isNightPhase } from "../domain/werewolf.js";
import { currentSpeakerId } from "../domain/undercover.js";
import type { SqliteGameStore } from "../infrastructure/sqliteGameStore.js";

export interface ViewOptions {
  godView?: boolean | undefined;
  /** Public projection for shared screens, whoever is signed in on them. */
  audience?: boolean | undefined;
}

export type EnvFactory = () => EngineEnv;

const RNG_RANGE = 2 ** 31;

const systemEnv: EnvFactory = () => ({
  rng: () => randomInt(RNG_RANGE) / RNG_RANGE,
  now: Date.now(),
});

const ACTION_STATUS: Record<ActionError, 400 | 403 | 409> = {
  notPlayer: 403,
  wrongPhase: 409,
  alreadyDone: 409,
  notYourTurn: 409,
  invalidTarget: 400,
  potionUnavailable: 400,
  tooEarly: 409,
  invalidAction: 400,
};

function gameError(reason: string, status: 400 | 403 | 404 | 409) {
  const code = status === 403 ? "FORBIDDEN" : status === 400 ? "VALIDATION_ERROR" : "CONFLICT";
  return err(appError(code, `games.error.${reason}`, `Game request rejected: ${reason}`, status));
}

export class PartyGameService {
  constructor(
    private readonly gameStore: SqliteGameStore,
    private readonly roomStore: SqliteRoomStore,
    private readonly settingsStore: SqliteSettingsStore,
    private readonly realtimeHub: RealtimeHub,
    private readonly aiHostService: AiHostService,
    private readonly loadContent: () => GameContent,
    private readonly createEnv: EnvFactory = systemEnv
  ) {}

  private controlPolicy(): GameControlPolicy {
    return this.settingsStore.getSettings().gameControlPolicy;
  }

  private canControl(user: AuthUser): boolean {
    return user.role === "host" || this.controlPolicy() === "all_members";
  }

  private envelope(user: AuthUser, roomId: string, options: ViewOptions): GameEnvelope {
    const content = this.loadContent();
    const main = this.gameStore.getSession(roomId, "main");
    const side = this.gameStore.getSession(roomId, "side");
    const seated = Boolean(main?.seats.some((s) => s.userId === user.id));
    // A host who plays must not be able to look at other people's cards.
    const canUseGodView = !options.audience && user.role === "host" && !seated;
    const project = (session: GameSession | null): GameView | null =>
      session
        ? projectGame(session, content, {
            userId: options.audience ? null : user.id,
            godView: canUseGodView && Boolean(options.godView),
          })
        : null;
    return {
      game: project(main),
      side: project(side),
      catalog: GAME_KINDS.map((kind) => ({ kind, limits: playerLimits(kind, content) })),
      controlPolicy: this.controlPolicy(),
      canControl: this.canControl(user),
      canUseGodView,
    };
  }

  getGame(user: AuthUser, roomCode: string, options: ViewOptions = {}): Result<GameEnvelope> {
    const room = resolveRoomAccess(this.roomStore, user, roomCode, "read");
    if (!room.ok) return room;
    return ok(this.envelope(user, room.data.id, options));
  }

  /** Common checks of every request that changes a current match. */
  private withSession(
    user: AuthUser,
    roomCode: string,
    needsControl: boolean,
    slot: GameSlot
  ): Result<{ room: RoomEntity; session: GameSession }> {
    const room = resolveRoomAccess(this.roomStore, user, roomCode, "write");
    if (!room.ok) return room;
    if (needsControl && !this.canControl(user)) {
      return gameError("controlForbidden", 403);
    }
    const session = this.gameStore.getSession(room.data.id, slot);
    if (!session) {
      return gameError("noneActive", 409);
    }
    return ok({ room: room.data, session });
  }

  private commitLobby(
    user: AuthUser,
    room: RoomEntity,
    result: SessionResult,
    options: ViewOptions
  ): Result<GameEnvelope> {
    if (!result.ok) {
      return gameError(result.reason satisfies SessionError, 409);
    }
    this.gameStore.saveSession(room.id, result.session, slotFor(result.session.kind));
    this.announce(room.code, result.session);
    return ok(this.envelope(user, room.id, options));
  }

  openLobby(
    user: AuthUser,
    roomCode: string,
    kind: GameKind,
    options: ViewOptions = {}
  ): Result<GameEnvelope> {
    const room = resolveRoomAccess(this.roomStore, user, roomCode, "write");
    if (!room.ok) return room;
    if (!this.canControl(user)) {
      return gameError("controlForbidden", 403);
    }
    const existing = this.gameStore.getSession(room.data.id, slotFor(kind));
    if (existing && existing.stage !== "finished") {
      return gameError("alreadyActive", 409);
    }
    const members = new Set(this.roomStore.listMembers(room.data.id).map((m) => m.userId));
    const returning = (existing?.seats ?? [])
      .filter((s) => members.has(s.userId))
      .slice(0, playerLimits(kind, this.loadContent()).max);
    return this.commitLobby(
      user,
      room.data,
      { ok: true, session: openLobby(randomUUID(), kind, returning) },
      options
    );
  }

  joinSeat(
    user: AuthUser,
    roomCode: string,
    slot: GameSlot,
    options: ViewOptions = {}
  ): Result<GameEnvelope> {
    const ctx = this.withSession(user, roomCode, false, slot);
    if (!ctx.ok) return ctx;
    const { room, session } = ctx.data;
    return this.commitLobby(
      user,
      room,
      takeSeat(
        session,
        { userId: user.id, name: user.displayName },
        playerLimits(session.kind, this.loadContent())
      ),
      options
    );
  }

  leaveSeat(
    user: AuthUser,
    roomCode: string,
    slot: GameSlot,
    options: ViewOptions = {}
  ): Result<GameEnvelope> {
    const ctx = this.withSession(user, roomCode, false, slot);
    if (!ctx.ok) return ctx;
    return this.commitLobby(user, ctx.data.room, leaveSeat(ctx.data.session, user.id), options);
  }

  removeSeat(
    user: AuthUser,
    roomCode: string,
    targetUserId: string,
    slot: GameSlot,
    options: ViewOptions = {}
  ): Result<GameEnvelope> {
    const ctx = this.withSession(user, roomCode, true, slot);
    if (!ctx.ok) return ctx;
    return this.commitLobby(user, ctx.data.room, leaveSeat(ctx.data.session, targetUserId), options);
  }

  /** Host-only, waiting room only: how long each player speaks. */
  updateOptions(
    user: AuthUser,
    roomCode: string,
    speechSeconds: number,
    options: ViewOptions = {}
  ): Result<GameEnvelope> {
    const ctx = this.withSession(user, roomCode, true, "main");
    if (!ctx.ok) return ctx;
    return this.commitLobby(
      user,
      ctx.data.room,
      setOptions(ctx.data.session, { speechSeconds }),
      options
    );
  }

  start(
    user: AuthUser,
    roomCode: string,
    slot: GameSlot,
    options: ViewOptions = {}
  ): Result<GameEnvelope> {
    const ctx = this.withSession(user, roomCode, true, slot);
    if (!ctx.ok) return ctx;
    const { room, session } = ctx.data;
    const result = startSession(session, this.loadContent(), this.createEnv());
    if (!result.ok) {
      return gameError(result.reason, 409);
    }
    this.gameStore.saveSession(room.id, result.session, slot);
    this.announce(room.code, result.session);
    this.wake(room.code, result.session);
    return ok(this.envelope(user, room.id, options));
  }

  act(
    user: AuthUser,
    roomCode: string,
    seq: number,
    action: GameAction,
    options: ViewOptions = {}
  ): Result<GameEnvelope> {
    const slot: GameSlot = action.type === "mission_submit" || action.type === "mission_toggle" ? "side" : "main";
    const ctx = this.withSession(user, roomCode, false, slot);
    if (!ctx.ok) return ctx;
    const { room, session } = ctx.data;
    const engine = session.engine;
    if (session.stage !== "playing" || !engine) {
      return gameError("wrongPhase", 409);
    }
    if (engine.step !== seq) {
      return gameError("staleAction", 409);
    }
    const result = applyEngineAction(engine, user.id, action, this.createEnv());
    if (!result.ok) {
      return gameError(result.reason, ACTION_STATUS[result.reason]);
    }
    this.commitEngine(room.id, room.code, session, withEngine(session, result.state));
    return ok(this.envelope(user, room.id, options));
  }

  advance(
    user: AuthUser,
    roomCode: string,
    seq: number,
    slot: GameSlot,
    options: ViewOptions = {}
  ): Result<GameEnvelope> {
    const ctx = this.withSession(user, roomCode, true, slot);
    if (!ctx.ok) return ctx;
    const { room, session } = ctx.data;
    const engine = session.engine;
    if (session.stage !== "playing" || !engine) {
      return gameError("wrongPhase", 409);
    }
    if (engine.step !== seq) {
      return gameError("staleAction", 409);
    }
    const next = advanceEngine(engine, this.createEnv());
    this.commitEngine(room.id, room.code, session, withEngine(session, next));
    return ok(this.envelope(user, room.id, options));
  }

  end(
    user: AuthUser,
    roomCode: string,
    slot: GameSlot,
    options: ViewOptions = {}
  ): Result<GameEnvelope> {
    const ctx = this.withSession(user, roomCode, true, slot);
    if (!ctx.ok) return ctx;
    const { room } = ctx.data;
    this.gameStore.deleteSession(room.id, slot);
    this.realtimeHub.broadcastPublic(room.code, {
      type: "game.state.updated",
      payload: { gameId: null },
    });
    return ok(this.envelope(user, room.id, options));
  }

  /** Called when a member is removed from the room: free the lobby seat. */
  releaseMember(roomId: string, roomCode: string, userId: string): void {
    for (const slot of ["main", "side"] as const) {
      const session = this.gameStore.getSession(roomId, slot);
      if (!session?.seats.some((s) => s.userId === userId)) continue;
      const result = leaveSeat(session, userId);
      if (result.ok) {
        this.gameStore.saveSession(roomId, result.session, slot);
        this.announce(roomCode, result.session);
      }
    }
  }

  releaseRoom(roomId: string): void {
    this.gameStore.deleteRoom(roomId);
  }

  /** Advances phases whose time ran out: discussions, clues, and night roles nobody can play. */
  sweep(): void {
    for (const { roomId, roomCode, session } of this.gameStore.listActive()) {
      const env = this.createEnv();
      const engine = session.engine;
      if (engine?.autoAdvanceAt && engine.autoAdvanceAt <= env.now) {
        this.commitEngine(roomId, roomCode, session, withEngine(session, advanceEngine(engine, env)));
      }
    }
  }

  async generateReport(
    user: AuthUser,
    roomCode: string,
    locale: SupportedLocale,
    options: ViewOptions = {}
  ): Promise<Result<GameEnvelope>> {
    const ctx = this.withSession(user, roomCode, false, "main");
    if (!ctx.ok) return ctx;
    const { room, session } = ctx.data;
    const engine = session.engine;
    if (
      session.stage !== "finished" ||
      !engine ||
      (engine.kind !== "werewolf" && engine.kind !== "undercover")
    ) {
      return gameError("noReport", 409);
    }

    const locales = new Set<SupportedLocale>([locale]);
    for (const member of this.roomStore.listMembers(room.id)) {
      if (session.seats.some((s) => s.userId === member.userId)) {
        locales.add(member.preferredLocale);
      }
    }
    const missing = [...locales].filter((l) => !session.reports[l]);
    if (missing.length > 0) {
      const narrations = await Promise.all(
        missing.map((target) =>
          this.aiHostService.narrate({
            gameType: engine.kind,
            phase: "game_over",
            roundNumber: engine.round,
            aliveCount: engine.players.filter((p) => p.alive).length,
            eliminatedNames: engine.players.filter((p) => !p.alive).map((p) => p.name),
            winner: engine.winner ?? undefined,
            locale: target,
          })
        )
      );
      // The match may have been replaced while the narrator was busy.
      const current = this.gameStore.getSession(room.id);
      if (current?.gameId !== session.gameId) {
        return gameError("noReport", 409);
      }
      const reports = { ...current.reports };
      for (const narration of narrations) {
        reports[narration.locale] = narration.text;
      }
      const updated = { ...current, reports };
      this.gameStore.saveSession(room.id, updated);
      this.announce(room.code, updated);
    }
    return ok(this.envelope(user, room.id, options));
  }

  private commitEngine(
    roomId: string,
    roomCode: string,
    before: GameSession,
    after: GameSession
  ): void {
    this.gameStore.saveSession(roomId, after, slotFor(after.kind));
    const stepped = before.engine?.step !== after.engine?.step || before.stage !== after.stage;
    const engine = after.engine;
    if (!stepped && engine?.kind === "werewolf" && isNightPhase(engine.phase)) {
      // A public refresh here would tell everyone that somebody just acted in the dark.
      const recipients = new Set([
        ...engine.players.filter((p) => p.role === "werewolf").map((p) => p.userId),
        ...this.roomStore
          .listMembers(roomId)
          .filter((m) => m.role === "host")
          .map((m) => m.userId),
      ]);
      for (const userId of recipients) {
        this.realtimeHub.sendPrivate(roomCode, userId, { type: "game.private.sync", payload: {} });
      }
      return;
    }
    this.announce(roomCode, after);
    if (stepped) {
      this.wake(roomCode, after);
    }
  }

  /** The public channel only says that something changed; clients fetch their own view. */
  private announce(roomCode: string, session: GameSession): void {
    this.realtimeHub.broadcastPublic(roomCode, {
      type: "game.state.updated",
      payload: {
        gameId: session.gameId,
        kind: session.kind,
        stage: session.stage,
        seq: session.engine?.step ?? 0,
      },
    });
  }

  /** Buzz exactly the players who have to act now. */
  private wake(roomCode: string, session: GameSession): void {
    const engine = session.engine;
    if (session.stage !== "playing" || !engine) return;
    for (const userId of playersToWake(engine)) {
      this.realtimeHub.sendPrivate(roomCode, userId, {
        type: "game.private.wake",
        payload: { phase: engine.phase },
      });
    }
  }
}

function playersToWake(engine: EngineState): string[] {
  const alive = (players: ReadonlyArray<{ userId: string; alive: boolean }>) =>
    players.filter((p) => p.alive).map((p) => p.userId);
  switch (engine.kind) {
    case "werewolf":
      // Everyone whose turn it is: the night roles, the hunter, the speaker, the voters.
      return actorsFor(engine).map((p) => p.userId);
    case "undercover": {
      if (engine.phase === "peek" || engine.phase === "vote") return alive(engine.players);
      const speaker = currentSpeakerId(engine);
      return speaker ? [speaker] : [];
    }
    default:
      return [];
  }
}
