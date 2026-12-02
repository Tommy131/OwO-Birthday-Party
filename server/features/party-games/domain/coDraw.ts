/** Pure deterministic state machine for Collaborative Birthday Canvas (`co_draw`). Zero IO. */
import {
  applyCanvasOp,
  CO_DRAW_MAX_STROKES,
  type CanvasOp,
  type DrawingStroke,
} from "../../../../src/domain/drawing.js";
import type { CoDrawPhase, GameAction, GameSeat } from "../../../../src/domain/gameViews.js";
import type { LocalizedTextMap } from "../../../../src/domain/types.js";
import { accept, pickRandom, reject, type EngineEnv, type EngineResult } from "./common.js";

export interface CoDrawThemeItem {
  id: string;
  title: LocalizedTextMap;
  detail: LocalizedTextMap;
}

export interface CoDrawState {
  kind: "co_draw";
  step: number;
  phase: CoDrawPhase;
  theme: CoDrawThemeItem;
  players: GameSeat[];
  strokes: DrawingStroke[];
  roundSeconds: number;
  autoAdvanceAt: number | null;
  timerEndsAt: number | null;
}

export function createCoDraw(
  seats: readonly GameSeat[],
  themes: readonly CoDrawThemeItem[],
  env: EngineEnv,
  roundSeconds: number
): CoDrawState {
  const theme = pickRandom(themes, env.rng) ?? themes[0]!;
  const safeSeconds = Math.max(15, roundSeconds);
  const durationMs = safeSeconds * 1000;

  return {
    kind: "co_draw",
    step: 1,
    phase: "creating",
    theme,
    players: [...seats],
    strokes: [],
    roundSeconds: safeSeconds,
    autoAdvanceAt: env.now + durationMs,
    timerEndsAt: env.now + durationMs,
  };
}

export function tagCoDrawOp(op: CanvasOp, actorId: string): CanvasOp {
  if (op.op === "upsert_stroke") {
    return {
      op: "upsert_stroke",
      stroke: {
        ...op.stroke,
        authorUserId: actorId,
      },
    };
  }
  return {
    op: op.op,
    authorUserId: actorId,
  };
}

export function applyCoDrawCanvasOp(
  state: CoDrawState,
  actorId: string,
  op: CanvasOp
): EngineResult<CoDrawState> {
  if (state.phase !== "creating") return reject("wrongPhase");
  if (!state.players.some((p) => p.userId === actorId)) return reject("notPlayer");
  const tagged = tagCoDrawOp(op, actorId);
  const strokes = applyCanvasOp(state.strokes, tagged, CO_DRAW_MAX_STROKES);
  return accept({
    ...state,
    strokes,
  });
}

export function applyCoDrawAction(
  _state: CoDrawState,
  _actorId: string,
  _action: GameAction
): EngineResult<CoDrawState> {
  return reject("invalidAction");
}

export function advanceCoDraw(state: CoDrawState): CoDrawState {
  if (state.phase === "creating") {
    return {
      ...state,
      step: state.step + 1,
      phase: "game_over",
      autoAdvanceAt: null,
      timerEndsAt: null,
    };
  }
  return state;
}

export function coDrawContributors(state: CoDrawState): string[] {
  const ids = new Set<string>();
  for (const stroke of state.strokes) {
    if (stroke.authorUserId) ids.add(stroke.authorUserId);
  }
  return state.players.filter((p) => ids.has(p.userId)).map((p) => p.userId);
}
