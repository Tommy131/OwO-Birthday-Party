import { randomInt, randomUUID } from "node:crypto";
import type { CanvasOp, DrawingStroke } from "../../../../src/domain/drawing.js";
import type {
  GameAction,
  GameEnvelope,
  GameKind,
  GameSlot,
  GameView,
} from "../../../../src/domain/gameViews.js";
import { GAME_KINDS } from "../../../../src/domain/gameViews.js";
import type { GameControlPolicy, LocalizedTextMap } from "../../../../src/domain/types.js";
import { appError, err, ok, type Result } from "../../../framework/result.js";
import type { AiHostService } from "../../ai-host/application/aiHostService.js";
import type { AuthUser, SupportedLocale } from "../../auth/domain/types.js";
import type { RealtimeHub } from "../../realtime/wsHub.js";
import { resolveRoomAccess } from "../../rooms/application/roomAccess.js";
import type { RoomEntity } from "../../rooms/domain/room.js";
import type { SqliteRoomStore } from "../../rooms/infrastructure/sqliteRoomStore.js";
import type { SqliteSettingsStore } from "../../setup/infrastructure/sqliteSettingsStore.js";
import { reconcileMissions, type MissionEvidence } from "../domain/casual.js";
import type { ActionError, EngineEnv } from "../domain/common.js";
import {
  advanceEngine,
  applyEngineAction,
  awaitedPlayers,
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
import {
  applyCoDrawCanvasOp,
  coDrawContributors,
  tagCoDrawOp,
} from "../domain/coDraw.js";
import {
  applyDrawChainCanvasOp,
  endChainReveal,
  typedTexts,
  withTranslation,
  type UntranslatedText,
} from "../domain/drawChain.js";
import { applyDrawGuessCanvasOp, currentDrawerId } from "../domain/drawGuess.js";
import { currentSpeakerId } from "../domain/undercover.js";
import { projectGame } from "../domain/views.js";
import { actorsFor, isNightPhase } from "../domain/werewolf.js";
import type { SqliteGameStore } from "../infrastructure/sqliteGameStore.js";

export interface ViewOptions {
  godView?: boolean | undefined;
  /** Public projection for shared screens, whoever is signed in on them. */
  audience?: boolean | undefined;
  gameId?: string | undefined;
}

export interface SessionTarget {
  gameId?: string | undefined;
  slot?: GameSlot | undefined;
}

export type EnvFactory = () => EngineEnv;

/**
 * What the missions need to know about the party outside of the game itself. Implemented by the
 * composition root on top of the photo wall, so the game feature never imports it.
 */
export interface MissionEvidencePort {
  evidenceFor(roomId: string): MissionEvidence;
}

export interface ArtworkArchiveInput {
  roomId: string;
  roomCode: string;
  gameId: string;
  gameKind: GameKind;
  roundNumber: number;
  stepIndex: number;
  artistUserId: string;
  artistName: string;
  prompt: LocalizedTextMap | null;
  guessText: string | null;
  guessedByName: string | null;
  solved: boolean;
  strokes: DrawingStroke[];
}

export interface ArtworkArchivePort {
  saveFromGame(input: ArtworkArchiveInput): void;
}

/**
 * How long a player may be gone (no open connection in the room) before the match stops waiting
 * for them. Long enough to survive a tunnel, a phone call or switching apps.
 */
export const ABSENT_GRACE_MS = 30_000;

const RNG_RANGE = 2 ** 31;
const ALL_LOCALES: readonly SupportedLocale[] = ["en", "zh-CN", "de", "id"];
const MAX_ACTIVE_GAMES_PER_ROOM = 6;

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
  invalidText: 400,
  duplicateText: 409,
};

function gameError(reason: string, status: 400 | 403 | 404 | 409) {
  const code = status === 403 ? "FORBIDDEN" : status === 400 ? "VALIDATION_ERROR" : "CONFLICT";
  return err(appError(code, `games.error.${reason}`, `Game request rejected: ${reason}`, status));
}

export class PartyGameService {
  /** `roomId:userId` → when the player was first seen without a connection. */
  private readonly offlineSince = new Map<string, number>();
  /** Translations run one after another, so a local model is not flooded. */
  private translations: Promise<void> = Promise.resolve();

  constructor(
    private readonly gameStore: SqliteGameStore,
    private readonly roomStore: SqliteRoomStore,
    private readonly settingsStore: SqliteSettingsStore,
    private readonly realtimeHub: RealtimeHub,
    private readonly aiHostService: AiHostService,
    private readonly loadContent: () => GameContent,
    private readonly createEnv: EnvFactory = systemEnv,
    private readonly evidencePort: MissionEvidencePort | null = null,
    private readonly absentGraceMs: number = ABSENT_GRACE_MS,
    private readonly artworkArchivePort: ArtworkArchivePort | null = null
  ) {}

  private controlPolicy(): GameControlPolicy {
    return this.settingsStore.getSettings().gameControlPolicy;
  }

  private canControl(user: AuthUser): boolean {
    return user.role === "host" || this.controlPolicy() === "all_members";
  }

  getMemberActiveGames(roomId: string): Record<string, GameKind> {
    return this.gameStore.listMemberActiveGames(roomId);
  }

  private resolveSession(
    roomId: string,
    userId: string,
    target: SessionTarget
  ): GameSession | null {
    if (target.gameId) {
      return this.gameStore.getSessionById(roomId, target.gameId);
    }
    const all = this.gameStore.listSessions(roomId);
    if (target.slot === "side") {
      return all.find((s) => s.kind === "missions") ?? null;
    }
    const board = all.filter((s) => s.kind !== "missions");
    return (
      board.find((s) => s.stage !== "finished" && s.seats.some((seat) => seat.userId === userId)) ??
      board.find((s) => s.seats.some((seat) => seat.userId === userId)) ??
      board[0] ??
      null
    );
  }

  private envelope(user: AuthUser, roomId: string, options: ViewOptions): GameEnvelope {
    const content = this.loadContent();
    const all = this.gameStore.listSessions(roomId);
    const games: GameView[] = all.map((session) => {
      const seatedInSession = session.seats.some((s) => s.userId === user.id);
      // A host who plays in this match must not see other people's cards in it.
      const sessionCanGodView = !options.audience && user.role === "host" && !seatedInSession;
      return projectGame(session, content, {
        userId: options.audience ? null : user.id,
        godView: sessionCanGodView && Boolean(options.godView),
        canUseGodView: sessionCanGodView,
      });
    });

    const side = games.find((g) => g.kind === "missions") ?? null;
    const board = games.filter((g) => g.kind !== "missions");
    const game =
      (options.gameId ? board.find((g) => g.gameId === options.gameId) : undefined) ??
      board.find((g) => g.seated && g.stage !== "finished") ??
      board.find((g) => g.seated) ??
      board[0] ??
      null;
    const canUseGodView = game
      ? Boolean(game.canUseGodView)
      : !options.audience && user.role === "host";

    return {
      games,
      game,
      side,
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
    target: SessionTarget
  ): Result<{ room: RoomEntity; session: GameSession }> {
    const room = resolveRoomAccess(this.roomStore, user, roomCode, "write");
    if (!room.ok) return room;
    if (needsControl && !this.canControl(user)) {
      return gameError("controlForbidden", 403);
    }
    const session = this.resolveSession(room.data.id, user.id, target);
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
    const session = this.reconciled(room.id, result.session);
    this.gameStore.saveSession(room.id, session);
    this.announce(room.id, room.code, session);
    return ok(
      this.envelope(user, room.id, {
        ...options,
        gameId: session.kind === "missions" ? options.gameId : session.gameId,
      })
    );
  }

  /** Re-derives the missions of a running round from the party's evidence. */
  private reconciled(roomId: string, session: GameSession): GameSession {
    const engine = session.engine;
    if (session.stage !== "playing" || engine?.kind !== "missions") return session;
    const next = reconcileMissions(
      engine,
      this.evidencePort?.evidenceFor(roomId) ?? null,
      this.createEnv().now
    );
    return next === engine ? session : withEngine(session, next);
  }

  /** Photos were added or removed: the people they tag may have completed a goal. */
  reconcileRoom(roomId: string, roomCode: string): void {
    for (const session of this.gameStore.listSessions(roomId)) {
      const next = this.reconciled(roomId, session);
      if (next !== session) this.commitEngine(roomId, roomCode, session, next);
    }
  }

  openLobby(
    user: AuthUser,
    roomCode: string,
    kind: GameKind,
    options: ViewOptions = {},
    playAgainGameId?: string
  ): Result<GameEnvelope> {
    const room = resolveRoomAccess(this.roomStore, user, roomCode, "write");
    if (!room.ok) return room;
    if (!this.canControl(user)) {
      return gameError("controlForbidden", 403);
    }
    const existingAll = this.gameStore.listSessions(room.data.id);
    const hasOpenLobbyByUser = existingAll.some(
      (s) =>
        s.stage === "lobby" &&
        (s.createdByUserId === user.id || (!s.createdByUserId && user.role === "host"))
    );
    if (hasOpenLobbyByUser) {
      return gameError("lobbyAlreadyOpen", 409);
    }
    if (kind === "missions") {
      const activeMissions = existingAll.find((s) => s.kind === "missions" && s.stage !== "finished");
      if (activeMissions) {
        return gameError("alreadyActive", 409);
      }
    }
    const activeCount = existingAll.filter((s) => s.stage !== "finished").length;
    if (activeCount >= MAX_ACTIVE_GAMES_PER_ROOM) {
      return gameError("alreadyActive", 409);
    }

    const replaced =
      (playAgainGameId
        ? existingAll.find(
            (s) => s.gameId === playAgainGameId && s.stage === "finished" && s.kind === kind
          )
        : undefined) ?? existingAll.find((s) => s.kind === kind && s.stage === "finished");

    const members = new Set(this.roomStore.listMembers(room.data.id).map((m) => m.userId));
    const returning = (replaced?.seats ?? [])
      .filter((s) => members.has(s.userId))
      .slice(0, playerLimits(kind, this.loadContent()).max);

    if (replaced) {
      this.gameStore.deleteSession(room.data.id, replaced.gameId);
    }

    return this.commitLobby(
      user,
      room.data,
      { ok: true, session: openLobby(randomUUID(), kind, returning, user.id) },
      options
    );
  }

  joinSeat(
    user: AuthUser,
    roomCode: string,
    target: SessionTarget,
    options: ViewOptions = {}
  ): Result<GameEnvelope> {
    const ctx = this.withSession(user, roomCode, false, target);
    if (!ctx.ok) return ctx;
    const { room, session } = ctx.data;
    if (session.kind !== "missions") {
      const alreadySeatedElsewhere = this.gameStore
        .listSessions(room.id)
        .some(
          (s) =>
            s.gameId !== session.gameId &&
            s.kind !== "missions" &&
            s.stage !== "finished" &&
            s.seats.some((seat) => seat.userId === user.id)
        );
      if (alreadySeatedElsewhere) {
        return gameError("alreadyInGame", 409);
      }
    }
    return this.commitLobby(
      user,
      room,
      takeSeat(
        session,
        { userId: user.id, name: user.displayName },
        playerLimits(session.kind, this.loadContent())
      ),
      { ...options, gameId: session.kind === "missions" ? options.gameId : session.gameId }
    );
  }

  leaveSeat(
    user: AuthUser,
    roomCode: string,
    target: SessionTarget,
    options: ViewOptions = {}
  ): Result<GameEnvelope> {
    const ctx = this.withSession(user, roomCode, false, target);
    if (!ctx.ok) return ctx;
    return this.commitLobby(user, ctx.data.room, leaveSeat(ctx.data.session, user.id), {
      ...options,
      gameId: ctx.data.session.kind === "missions" ? options.gameId : ctx.data.session.gameId,
    });
  }

  removeSeat(
    user: AuthUser,
    roomCode: string,
    targetUserId: string,
    target: SessionTarget,
    options: ViewOptions = {}
  ): Result<GameEnvelope> {
    const ctx = this.withSession(user, roomCode, true, target);
    if (!ctx.ok) return ctx;
    return this.commitLobby(user, ctx.data.room, leaveSeat(ctx.data.session, targetUserId), {
      ...options,
      gameId: ctx.data.session.kind === "missions" ? options.gameId : ctx.data.session.gameId,
    });
  }

  /** Host-only, waiting room only: how long each player speaks. */
  updateOptions(
    user: AuthUser,
    roomCode: string,
    speechSeconds: number,
    target: SessionTarget = {},
    options: ViewOptions = {}
  ): Result<GameEnvelope> {
    const ctx = this.withSession(user, roomCode, true, target);
    if (!ctx.ok) return ctx;
    return this.commitLobby(
      user,
      ctx.data.room,
      setOptions(ctx.data.session, { speechSeconds }),
      { ...options, gameId: ctx.data.session.gameId }
    );
  }

  start(
    user: AuthUser,
    roomCode: string,
    target: SessionTarget,
    options: ViewOptions = {}
  ): Result<GameEnvelope> {
    const ctx = this.withSession(user, roomCode, true, target);
    if (!ctx.ok) return ctx;
    const { room, session } = ctx.data;
    const result = startSession(session, this.loadContent(), this.createEnv());
    if (!result.ok) {
      return gameError(result.reason, 409);
    }
    this.gameStore.saveSession(room.id, result.session);
    this.announce(room.id, room.code, result.session);
    this.wake(room.code, result.session);
    return ok(
      this.envelope(user, room.id, {
        ...options,
        gameId: result.session.kind === "missions" ? options.gameId : result.session.gameId,
      })
    );
  }

  act(
    user: AuthUser,
    roomCode: string,
    seq: number,
    action: GameAction,
    target: SessionTarget = {},
    options: ViewOptions = {}
  ): Result<GameEnvelope> {
    const inferredSlot: GameSlot =
      action.type === "mission_submit" ||
      action.type === "mission_text" ||
      action.type === "mission_ready"
        ? "side"
        : "main";
    const ctx = this.withSession(user, roomCode, false, {
      gameId: target.gameId,
      slot: target.slot ?? inferredSlot,
    });
    if (!ctx.ok) return ctx;
    const { room, session } = ctx.data;
    const engine = session.engine;
    if (session.stage !== "playing" || !engine) {
      return gameError("wrongPhase", 409);
    }
    // Mission actions are independent contributions of many players at once, so they are
    // never rejected for racing with somebody else's.
    if (engine.kind !== "missions" && engine.step !== seq) {
      return gameError("staleAction", 409);
    }
    const result = applyEngineAction(engine, user.id, action, this.createEnv());
    if (!result.ok) {
      return gameError(result.reason, ACTION_STATUS[result.reason]);
    }
    const acted = this.reconciled(room.id, withEngine(session, result.state));
    this.commitEngine(room.id, room.code, session, acted);
    return ok(
      this.envelope(user, room.id, {
        ...options,
        gameId: session.kind === "missions" ? options.gameId : session.gameId,
      })
    );
  }

  draw(
    user: AuthUser,
    roomCode: string,
    op: CanvasOp,
    target: SessionTarget = {}
  ): Result<{ gameId: string; round: number; strokesCount: number }> {
    const ctx = this.withSession(user, roomCode, false, {
      gameId: target.gameId,
      slot: target.slot ?? "main",
    });
    if (!ctx.ok) return ctx;
    const { room, session } = ctx.data;
    const engine = session.engine;
    if (session.stage !== "playing" || !engine) {
      return gameError("wrongPhase", 409);
    }
    if (engine.kind === "draw_guess") {
      const result = applyDrawGuessCanvasOp(engine, user.id, op);
      if (!result.ok) {
        return gameError(result.reason, ACTION_STATUS[result.reason]);
      }
      this.gameStore.saveSession(room.id, withEngine(session, result.state));
      this.realtimeHub.broadcastPublic(room.code, {
        type: "game.canvas.updated",
        payload: {
          gameId: session.gameId,
          round: result.state.round,
          op,
          strokesCount: result.state.strokes.length,
        },
      });
      return ok({
        gameId: session.gameId,
        round: result.state.round,
        strokesCount: result.state.strokes.length,
      });
    }
    if (engine.kind === "draw_chain") {
      const result = applyDrawChainCanvasOp(engine, user.id, op);
      if (!result.ok) {
        return gameError(result.reason, ACTION_STATUS[result.reason]);
      }
      this.gameStore.saveSession(room.id, withEngine(session, result.state));
      return ok({
        gameId: session.gameId,
        round: result.state.stepNumber,
        strokesCount: (result.state.draftDrawings[user.id] ?? []).length,
      });
    }
    if (engine.kind === "co_draw") {
      const result = applyCoDrawCanvasOp(engine, user.id, op);
      if (!result.ok) {
        return gameError(result.reason, ACTION_STATUS[result.reason]);
      }
      this.gameStore.saveSession(room.id, withEngine(session, result.state));
      const taggedOp = tagCoDrawOp(op, user.id);
      this.realtimeHub.broadcastPublic(room.code, {
        type: "game.canvas.updated",
        payload: {
          gameId: session.gameId,
          round: 1,
          op: taggedOp,
          strokesCount: result.state.strokes.length,
        },
      });
      return ok({
        gameId: session.gameId,
        round: 1,
        strokesCount: result.state.strokes.length,
      });
    }
    return gameError("wrongPhase", 409);
  }

  advance(
    user: AuthUser,
    roomCode: string,
    seq: number,
    target: SessionTarget,
    options: ViewOptions = {}
  ): Result<GameEnvelope> {
    const ctx = this.withSession(user, roomCode, true, target);
    if (!ctx.ok) return ctx;
    const { room, session } = ctx.data;
    const engine = session.engine;
    if (session.stage !== "playing" || !engine) {
      return gameError("wrongPhase", 409);
    }
    if (engine.step !== seq) {
      return gameError("staleAction", 409);
    }
    // The chain reveal paces itself: the host can only end it, and not over an open vote.
    const next =
      engine.kind === "draw_chain" && engine.phase === "reveal"
        ? endChainReveal(engine, this.createEnv())
        : advanceEngine(engine, this.createEnv());
    if (!next) return gameError("tooEarly", 409);
    this.commitEngine(room.id, room.code, session, withEngine(session, next));
    return ok(
      this.envelope(user, room.id, {
        ...options,
        gameId: session.kind === "missions" ? options.gameId : session.gameId,
      })
    );
  }

  end(
    user: AuthUser,
    roomCode: string,
    target: SessionTarget,
    options: ViewOptions = {}
  ): Result<GameEnvelope> {
    const ctx = this.withSession(user, roomCode, true, target);
    if (!ctx.ok) return ctx;
    const { room, session } = ctx.data;
    this.gameStore.deleteSession(room.id, session.gameId);
    this.realtimeHub.broadcastPublic(room.code, {
      type: "game.state.updated",
      payload: {
        gameId: null,
        endedGameId: session.gameId,
        memberGames: this.gameStore.listMemberActiveGames(room.id),
      },
    });
    return ok(
      this.envelope(user, room.id, {
        ...options,
        gameId: options.gameId === session.gameId ? undefined : options.gameId,
      })
    );
  }

  /** Called when a member is removed from the room: free any lobby/missions seats they held. */
  releaseMember(roomId: string, roomCode: string, userId: string): void {
    for (const session of this.gameStore.listSessions(roomId)) {
      if (!session.seats.some((s) => s.userId === userId)) continue;
      const result = leaveSeat(session, userId);
      if (result.ok) {
        const next = this.reconciled(roomId, result.session);
        this.gameStore.saveSession(roomId, next);
        this.announce(roomId, roomCode, next);
      }
    }
  }

  releaseRoom(roomId: string): void {
    this.gameStore.deleteRoom(roomId);
  }

  /**
   * Advances phases whose time ran out (discussions, clues, night roles nobody can play) and
   * phases that only wait for players who have left the room.
   */
  sweep(): void {
    const env = this.createEnv();
    const active = this.gameStore.listActive();
    this.trackPresence(active, env.now);
    for (const { roomId, roomCode, session } of active) {
      const engine = session.engine;
      if (engine?.kind === "missions") {
        // Countdowns that ran out complete here; photo tags are also picked up on every tick.
        const next = this.reconciled(roomId, session);
        if (next !== session) this.commitEngine(roomId, roomCode, session, next);
        continue;
      }
      if (engine?.autoAdvanceAt && engine.autoAdvanceAt <= env.now) {
        this.commitEngine(roomId, roomCode, session, withEngine(session, advanceEngine(engine, env)));
        continue;
      }
      if (engine && this.onlyAbsentPlayersAreAwaited(roomId, engine, env.now)) {
        // Skipping is what the host's "skip" button does: whoever has not acted simply does not.
        this.commitEngine(roomId, roomCode, session, withEngine(session, advanceEngine(engine, env)));
      }
    }
  }

  /** Remembers since when each seated player has had no connection to their room. */
  private trackPresence(
    active: ReadonlyArray<{ roomId: string; roomCode: string; session: GameSession }>,
    now: number
  ): void {
    const seen = new Set<string>();
    for (const { roomId, roomCode, session } of active) {
      const online = new Set(this.realtimeHub.onlineUsers(roomCode));
      for (const seat of session.seats) {
        const key = `${roomId}:${seat.userId}`;
        seen.add(key);
        if (online.has(seat.userId)) this.offlineSince.delete(key);
        else if (!this.offlineSince.has(key)) this.offlineSince.set(key, now);
      }
    }
    for (const key of this.offlineSince.keys()) {
      if (!seen.has(key)) this.offlineSince.delete(key);
    }
  }

  private onlyAbsentPlayersAreAwaited(roomId: string, engine: EngineState, now: number): boolean {
    const awaited = awaitedPlayers(engine);
    return (
      awaited.length > 0 &&
      awaited.every((userId) => {
        const since = this.offlineSince.get(`${roomId}:${userId}`);
        return since !== undefined && now - since >= this.absentGraceMs;
      })
    );
  }

  async generateReport(
    user: AuthUser,
    roomCode: string,
    locale: SupportedLocale,
    target: SessionTarget = {},
    options: ViewOptions = {}
  ): Promise<Result<GameEnvelope>> {
    const ctx = this.withSession(user, roomCode, false, target);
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
        missing.map((targetLocale) =>
          this.aiHostService.narrate({
            gameType: engine.kind,
            phase: "game_over",
            roundNumber: engine.round,
            aliveCount: engine.players.filter((p) => p.alive).length,
            eliminatedNames: engine.players.filter((p) => !p.alive).map((p) => p.name),
            winner: engine.winner ?? undefined,
            locale: targetLocale,
          })
        )
      );
      // The match may have been replaced while the narrator was busy.
      const current = this.gameStore.getSessionById(room.id, session.gameId);
      if (!current || current.gameId !== session.gameId) {
        return gameError("noReport", 409);
      }
      const reports = { ...current.reports };
      for (const narration of narrations) {
        reports[narration.locale] = narration.text;
      }
      const updated = { ...current, reports };
      this.gameStore.saveSession(room.id, updated);
      this.announce(room.id, room.code, updated);
    }
    return ok(this.envelope(user, room.id, { ...options, gameId: session.gameId }));
  }

  private commitEngine(
    roomId: string,
    roomCode: string,
    before: GameSession,
    after: GameSession
  ): void {
    this.gameStore.saveSession(roomId, after);
    this.translateChainTexts(roomId, roomCode, before, after);
    if (
      this.artworkArchivePort &&
      before.engine?.kind === "draw_guess" &&
      before.engine.phase === "drawing" &&
      after.engine?.kind === "draw_guess" &&
      after.engine.phase === "round_reveal" &&
      after.engine.strokes.length > 0
    ) {
      const artistUserId = currentDrawerId(before.engine);
      const artistName =
        before.engine.players.find((p) => p.userId === artistUserId)?.name ?? "";
      this.artworkArchivePort.saveFromGame({
        roomId,
        roomCode,
        gameId: after.gameId,
        gameKind: after.kind,
        roundNumber: after.engine.round,
        stepIndex: 1,
        artistUserId,
        artistName,
        prompt: after.engine.currentWord.word,
        guessText: null,
        guessedByName: after.engine.solvers.map((s) => s.name).join(", ") || null,
        solved: after.engine.solvers.length > 0,
        strokes: after.engine.strokes,
      });
    }
    if (
      this.artworkArchivePort &&
      before.engine?.kind === "draw_chain" &&
      before.engine.phase === "draw_step" &&
      after.engine?.kind === "draw_chain" &&
      after.engine.phase !== "draw_step"
    ) {
      const targetStep = before.engine.stepNumber;
      for (const book of after.engine.books) {
        const entry = book.entries.find((e) => e.step === targetStep);
        if (!entry || entry.kind !== "drawing" || entry.strokes.length === 0) continue;
        const prevEntry = book.entries.find((e) => e.step === targetStep - 1);
        this.artworkArchivePort.saveFromGame({
          roomId,
          roomCode,
          gameId: after.gameId,
          gameKind: after.kind,
          roundNumber: book.bookIndex + 1,
          stepIndex: entry.step,
          artistUserId: entry.authorUserId,
          artistName: entry.authorName,
          prompt: null,
          guessText: prevEntry?.kind === "text" ? prevEntry.text : null,
          guessedByName: prevEntry?.kind === "text" ? prevEntry.authorName : null,
          solved: true,
          strokes: entry.strokes,
        });
      }
    }
    if (
      this.artworkArchivePort &&
      before.engine?.kind === "co_draw" &&
      before.engine.phase === "creating" &&
      after.engine?.kind === "co_draw" &&
      after.engine.phase === "game_over" &&
      after.engine.strokes.length > 0
    ) {
      const contributorIds = coDrawContributors(after.engine);
      const contributors = after.engine.players.filter((p) => contributorIds.includes(p.userId));
      const artistUserId = contributors[0]?.userId ?? after.engine.players[0]?.userId ?? "team";
      const artistName =
        contributors.length > 0
          ? contributors.map((p) => p.name).join(", ")
          : after.engine.players.map((p) => p.name).join(", ");
      this.artworkArchivePort.saveFromGame({
        roomId,
        roomCode,
        gameId: after.gameId,
        gameKind: after.kind,
        roundNumber: 1,
        stepIndex: 1,
        artistUserId,
        artistName,
        prompt: after.engine.theme.title,
        guessText: null,
        guessedByName: null,
        solved: true,
        strokes: after.engine.strokes,
      });
    }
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
    this.announce(roomId, roomCode, after);
    if (stepped) {
      this.wake(roomCode, after);
    }
  }

  /** Resolves once the translations queued so far have been applied or given up on. */
  translationsSettled(): Promise<void> {
    return this.translations;
  }

  /** Players read each other's sentences; the match never waits for the translator. */
  private translateChainTexts(
    roomId: string,
    roomCode: string,
    before: GameSession,
    after: GameSession
  ): void {
    const was = before.engine;
    const now = after.engine;
    if (was?.kind !== "draw_chain" || now?.kind !== "draw_chain") return;
    if (was.phase !== "write_prompt" && was.phase !== "guess_step") return;
    if (now.stepNumber === was.stepNumber && now.phase === was.phase) return;

    const locales = new Map(
      this.roomStore.listMembers(roomId).map((m) => [m.userId, m.preferredLocale])
    );
    for (const target of typedTexts(now, was.stepNumber)) {
      const source = locales.get(target.authorUserId) ?? "en";
      this.translations = this.translations
        .then(() => this.translateOne(roomId, roomCode, after.gameId, source, target))
        .catch(() => {
          // The original text stays on screen.
        });
    }
  }

  private async translateOne(
    roomId: string,
    roomCode: string,
    gameId: string,
    source: SupportedLocale,
    target: UntranslatedText
  ): Promise<void> {
    // Every language is asked for: people do not always type in their app language.
    const texts = await this.aiHostService.translate(target.text, source, [...ALL_LOCALES]);
    if (Object.keys(texts).length === 0) return;
    const current = this.gameStore.getSessionById(roomId, gameId);
    if (current?.engine?.kind !== "draw_chain") return;
    const updated = { ...current, engine: withTranslation(current.engine, target, texts) };
    this.gameStore.saveSession(roomId, updated);
    this.announce(roomId, roomCode, updated);
  }

  /** The public channel only says that something changed; clients fetch their own view. */
  private announce(roomId: string, roomCode: string, session: GameSession): void {
    this.realtimeHub.broadcastPublic(roomCode, {
      type: "game.state.updated",
      payload: {
        gameId: session.gameId,
        kind: session.kind,
        stage: session.stage,
        seq: session.engine?.step ?? 0,
        memberGames: this.gameStore.listMemberActiveGames(roomId),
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
        payload: { phase: engine.phase, gameId: session.gameId },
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
    case "draw_guess":
      if (engine.phase === "gallery_vote") return engine.players.map((p) => p.userId);
      return engine.phase === "choosing" ? [currentDrawerId(engine)] : [];
    case "draw_chain":
      return engine.phase === "gallery_vote" ||
        engine.phase === "write_prompt" ||
        engine.phase === "draw_step" ||
        engine.phase === "guess_step"
        ? engine.players.map((p) => p.userId)
        : [];
    case "co_draw":
      return engine.phase === "creating" ? engine.players.map((p) => p.userId) : [];
    default:
      return [];
  }
}
