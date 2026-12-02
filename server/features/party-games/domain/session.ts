/**
 * Match lifecycle of one room: (idle) → lobby → playing → finished → (idle).
 * Idle is represented by the absence of a session.
 */
import {
  DEFAULT_SPEECH_SECONDS,
  SPEECH_SECONDS_RANGE,
  type GameAction,
  type GameKind,
  type GameOptions,
  GameSeat,
  GameStage,
  PlayerLimits,
} from "../../../../src/domain/gameViews.js";
import type {
  MissionCardItem,
  SupportedLocale,
  TriviaQuestionItem,
} from "../../../../src/domain/types.js";
import {
  advanceMissions,
  advanceTrivia,
  applyMissionsAction,
  applyTriviaAction,
  createMissions,
  createTrivia,
  type MissionsState,
  type TriviaState,
} from "./casual.js";
import { pickRandom, type EngineEnv, type EngineResult } from "./common.js";
import { galleryVoters } from "./gallery.js";
import {
  advanceCoDraw,
  applyCoDrawAction,
  createCoDraw,
  type CoDrawState,
  type CoDrawThemeItem,
} from "./coDraw.js";
import {
  advanceDrawChain,
  applyDrawChainAction,
  createDrawChain,
  pageToJudge,
  upgradeDrawChain,
  type DrawChainState,
} from "./drawChain.js";
import {
  advanceDrawGuess,
  applyDrawGuessAction,
  createDrawGuess,
  currentDrawerId,
  upgradeDrawGuess,
  type DrawGuessState,
  type DrawGuessWordItem,
} from "./drawGuess.js";
import {
  advanceUndercover,
  applyUndercoverAction,
  createUndercover,
  currentSpeakerId,
  type UndercoverState,
  type WordPair,
} from "./undercover.js";
import {
  actorsFor,
  advanceWerewolf,
  applyWerewolfAction,
  createWerewolf,
  findPreset,
  type WerewolfPreset,
  type WerewolfState,
} from "./werewolf.js";

export const SESSION_VERSION = 4;

/** Drawing takes longer than speaking. */
const DEFAULT_SECONDS: Partial<Record<GameKind, number>> = {
  draw_guess: 80,
  draw_chain: 90,
  co_draw: SPEECH_SECONDS_RANGE.max,
};

export type EngineState =
  | WerewolfState
  | UndercoverState
  | DrawGuessState
  | DrawChainState
  | CoDrawState
  | MissionsState
  | TriviaState;

export interface GameContent {
  werewolfPresets: WerewolfPreset[];
  wordPairs: WordPair[];
  missions: MissionCardItem[];
  trivia: TriviaQuestionItem[];
  drawGuessWords: DrawGuessWordItem[];
  coDrawThemes: CoDrawThemeItem[];
}

export interface GameSession {
  version: typeof SESSION_VERSION;
  gameId: string;
  kind: GameKind;
  stage: GameStage;
  createdByUserId?: string | undefined;
  options: GameOptions;
  seats: GameSeat[];
  startedAt: string | null;
  engine: EngineState | null;
  reports: Partial<Record<SupportedLocale, string>>;
}

export type SessionError =
  | "notInLobby"
  | "lobbyFull"
  | "notEnoughPlayers"
  | "contentMissing"
  | "invalidOptions";

export type SessionResult =
  | { ok: true; session: GameSession }
  | { ok: false; reason: SessionError };

export function playerLimits(kind: GameKind, content: GameContent): PlayerLimits {
  switch (kind) {
    case "werewolf":
      return {
        min: Math.min(...content.werewolfPresets.map((p) => p.minPlayers)),
        max: Math.max(...content.werewolfPresets.map((p) => p.maxPlayers)),
      };
    case "undercover":
      return { min: 4, max: 15 };
    case "draw_guess":
      return { min: 2, max: 15 };
    case "draw_chain":
      // With two players, step three would hand everybody their own book back.
      return { min: 3, max: 12 };
    case "co_draw":
      return { min: 1, max: 20 };
    default:
      return { min: 1, max: 50 };
  }
}

/** `previous` are the players of the last match, who keep their seats for the next one. */
export function openLobby(
  gameId: string,
  kind: GameKind,
  previous: ReadonlyArray<{ userId: string; name: string }> = [],
  createdByUserId?: string
): GameSession {
  return {
    version: SESSION_VERSION,
    gameId,
    kind,
    stage: "lobby",
    ...(createdByUserId ? { createdByUserId } : {}),
    options: { speechSeconds: DEFAULT_SECONDS[kind] ?? DEFAULT_SPEECH_SECONDS },
    seats: renumber(previous),
    startedAt: null,
    engine: null,
    reports: {},
  };
}

function renumber(seats: ReadonlyArray<{ userId: string; name: string }>): GameSeat[] {
  return seats.map((s, idx) => ({ userId: s.userId, name: s.name, seat: idx + 1 }));
}

/** The host sets these in the waiting room; later changes would be unfair to those playing. */
export function setOptions(session: GameSession, options: GameOptions): SessionResult {
  if (session.stage !== "lobby") return { ok: false, reason: "notInLobby" };
  const seconds = Math.round(options.speechSeconds);
  if (seconds < SPEECH_SECONDS_RANGE.min || seconds > SPEECH_SECONDS_RANGE.max) {
    return { ok: false, reason: "invalidOptions" };
  }
  return { ok: true, session: { ...session, options: { speechSeconds: seconds } } };
}

export function takeSeat(
  session: GameSession,
  player: { userId: string; name: string },
  limits: PlayerLimits
): SessionResult {
  if (!seatsAreOpen(session)) return { ok: false, reason: "notInLobby" };
  if (session.seats.some((s) => s.userId === player.userId)) return { ok: true, session };
  if (session.seats.length >= limits.max) return { ok: false, reason: "lobbyFull" };
  return { ok: true, session: withSeats(session, [...session.seats, player]) };
}

/** Late arrivals may still pick up missions; every other game locks its seats at the start. */
function seatsAreOpen(session: GameSession): boolean {
  return (
    session.stage === "lobby" || (session.stage === "playing" && session.kind === "missions")
  );
}

function withSeats(
  session: GameSession,
  players: ReadonlyArray<{ userId: string; name: string }>
): GameSession {
  const seats = renumber(players);
  const engine =
    session.engine?.kind === "missions" ? { ...session.engine, players: seats } : session.engine;
  return { ...session, seats, engine };
}

export function leaveSeat(session: GameSession, userId: string): SessionResult {
  if (!seatsAreOpen(session)) return { ok: false, reason: "notInLobby" };
  return {
    ok: true,
    session: withSeats(
      session,
      session.seats.filter((s) => s.userId !== userId)
    ),
  };
}

export function startSession(
  session: GameSession,
  content: GameContent,
  env: EngineEnv
): SessionResult {
  if (session.stage !== "lobby") return { ok: false, reason: "notInLobby" };
  const { seats, kind } = session;
  if (seats.length < playerLimits(kind, content).min) {
    return { ok: false, reason: "notEnoughPlayers" };
  }

  let engine: EngineState;
  if (kind === "werewolf") {
    const preset = findPreset(content.werewolfPresets, seats.length);
    if (!preset) return { ok: false, reason: "contentMissing" };
    engine = createWerewolf(seats, preset, env, session.options.speechSeconds);
  } else if (kind === "undercover") {
    const pair = pickRandom(content.wordPairs, env.rng);
    if (!pair) return { ok: false, reason: "contentMissing" };
    engine = createUndercover(seats, pair, env, session.options.speechSeconds);
  } else if (kind === "draw_guess") {
    if (content.drawGuessWords.length === 0) return { ok: false, reason: "contentMissing" };
    engine = createDrawGuess(seats, content.drawGuessWords, env, session.options.speechSeconds);
  } else if (kind === "draw_chain") {
    if (content.drawGuessWords.length === 0) return { ok: false, reason: "contentMissing" };
    engine = createDrawChain(seats, content.drawGuessWords, env, session.options.speechSeconds);
  } else if (kind === "co_draw") {
    if (content.coDrawThemes.length === 0) return { ok: false, reason: "contentMissing" };
    engine = createCoDraw(seats, content.coDrawThemes, env, session.options.speechSeconds);
  } else if (kind === "missions") {
    if (content.missions.length === 0) return { ok: false, reason: "contentMissing" };
    engine = createMissions(seats, content.missions);
  } else {
    if (content.trivia.length === 0) return { ok: false, reason: "contentMissing" };
    engine = createTrivia(seats, content.trivia);
  }

  return {
    ok: true,
    session: {
      ...session,
      stage: "playing",
      startedAt: new Date(env.now).toISOString(),
      engine,
    },
  };
}

/** Brings a stored match up to the shape the current engines expect. */
export function upgradeSession(session: GameSession): GameSession {
  const engine = session.engine;
  if (engine?.kind === "draw_guess") return { ...session, engine: upgradeDrawGuess(engine) };
  if (engine?.kind === "draw_chain") return { ...session, engine: upgradeDrawChain(engine) };
  return session;
}

export function withEngine(session: GameSession, engine: EngineState): GameSession {
  return {
    ...session,
    engine,
    stage: engine.phase === "game_over" ? "finished" : "playing",
  };
}

export function applyEngineAction(
  engine: EngineState,
  actorId: string,
  action: GameAction,
  env: EngineEnv
): EngineResult<EngineState> {
  switch (engine.kind) {
    case "werewolf":
      return applyWerewolfAction(engine, actorId, action, env);
    case "undercover":
      return applyUndercoverAction(engine, actorId, action, env);
    case "draw_guess":
      return applyDrawGuessAction(engine, actorId, action, env);
    case "draw_chain":
      return applyDrawChainAction(engine, actorId, action, env);
    case "co_draw":
      return applyCoDrawAction(engine, actorId, action);
    case "missions":
      return applyMissionsAction(engine, actorId, action, env.now);
    case "trivia":
      return applyTriviaAction(engine, actorId, action);
  }
}

/**
 * The players the match is waiting for right now. A phase that waits on somebody who has left
 * (closed the browser, lost the connection) would never end, so the server skips them.
 * Missions never block: they have no phase that waits for a particular player.
 */
export function awaitedPlayers(engine: EngineState): string[] {
  switch (engine.kind) {
    case "werewolf": {
      const actors = actorsFor(engine).map((p) => p.userId);
      switch (engine.phase) {
        case "role_reveal":
          return actors.filter((id) => !engine.readyIds.includes(id));
        case "night_wolf":
          return actors.filter((id) => !(id in engine.wolfVotes));
        case "day_vote":
          return actors.filter((id) => !(id in engine.dayVotes));
        default:
          return actors;
      }
    }
    case "undercover": {
      const alive = engine.players.filter((p) => p.alive);
      switch (engine.phase) {
        case "peek":
          return alive.filter((p) => !p.seen).map((p) => p.userId);
        case "clue": {
          const speaker = currentSpeakerId(engine);
          return speaker ? [speaker] : [];
        }
        case "vote":
          return alive.filter((p) => !engine.votes[p.userId]).map((p) => p.userId);
        default:
          return [];
      }
    }
    case "trivia": {
      const question = engine.questions[engine.index];
      if (engine.phase !== "question" || !question) return [];
      return engine.players
        .filter((p) => engine.answers[p.userId]?.[question.id] === undefined)
        .map((p) => p.userId);
    }
    case "missions":
    case "co_draw":
      return [];
    case "draw_guess": {
      if (engine.phase === "gallery_vote") {
        return galleryVoters(engine.gallery, engine.players).filter((id) => !engine.votes[id]);
      }
      const drawer = currentDrawerId(engine);
      if (engine.phase === "choosing") return [drawer];
      if (engine.phase !== "drawing") return [];
      // A drawer who left before the first line leaves nothing to guess.
      if (engine.strokes.length === 0) return [drawer];
      return engine.players
        .map((p) => p.userId)
        .filter((id) => id !== drawer && !engine.solvers.some((s) => s.userId === id));
    }
    case "draw_chain": {
      if (engine.phase === "reveal") {
        const key = pageToJudge(engine);
        if (!key || engine.judgeClosed) return [];
        return engine.players
          .map((p) => p.userId)
          .filter((id) => engine.judgeVotes[key]?.[id] === undefined);
      }
      if (engine.phase === "gallery_vote") {
        return galleryVoters(engine.gallery, engine.players).filter((id) => !engine.votes[id]);
      }
      if (engine.phase === "write_prompt" || engine.phase === "guess_step") {
        return engine.players
          .filter((p) => !(p.userId in engine.pendingTexts))
          .map((p) => p.userId);
      }
      if (engine.phase === "draw_step") {
        return engine.players
          .filter((p) => !(p.userId in engine.pendingDrawings))
          .map((p) => p.userId);
      }
      return [];
    }
  }
}

export function advanceEngine(engine: EngineState, env: EngineEnv): EngineState {
  switch (engine.kind) {
    case "werewolf":
      return advanceWerewolf(engine, env);
    case "undercover":
      return advanceUndercover(engine, env);
    case "draw_guess":
      return advanceDrawGuess(engine, env);
    case "draw_chain":
      return advanceDrawChain(engine, env);
    case "co_draw":
      return advanceCoDraw(engine);
    case "missions":
      return advanceMissions(engine, env);
    case "trivia":
      return advanceTrivia(engine, env);
  }
}
