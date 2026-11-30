export type GameKind = "werewolf" | "undercover" | "missions" | "trivia";

export interface ArenaSessionState {
  activeGame: GameKind | null;
  startedAt: string | null;
}

export function createArenaSession(): ArenaSessionState {
  return {
    activeGame: null,
    startedAt: null,
  };
}

export function startArenaGame(
  state: ArenaSessionState,
  game: GameKind,
  nowIso = new Date().toISOString()
): { ok: true; state: ArenaSessionState } | { ok: false; reason: "GAME_ALREADY_ACTIVE"; activeGame: GameKind } {
  if (state.activeGame !== null) {
    return {
      ok: false,
      reason: "GAME_ALREADY_ACTIVE",
      activeGame: state.activeGame,
    };
  }
  return {
    ok: true,
    state: {
      activeGame: game,
      startedAt: nowIso,
    },
  };
}

export function endArenaGame(): ArenaSessionState {
  return {
    activeGame: null,
    startedAt: null,
  };
}
