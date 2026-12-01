/**
 * Public happenings of a match (night falls, somebody dies, a vote, a shot, the end) turned into
 * short full-screen effects. They are derived from the public log and phase, which every phone
 * and the TV receive at the same moment, so the whole room sees them together.
 */
import { useEffect, useRef, useState } from "react";
import type { GameView } from "@domain/gameViews";

export type GameEffectKind =
  | "night_fall"
  | "night_deaths"
  | "night_peaceful"
  | "vote_out"
  | "vote_none"
  | "vote_runoff"
  | "hunter_shot"
  | "hunter_pass"
  | "winner_good"
  | "winner_werewolf"
  | "winner_civilian"
  | "winner_undercover";

export interface GameEffect {
  id: string;
  kind: GameEffectKind;
  names: string[];
}

const LOG_EFFECTS: Record<string, GameEffectKind> = {
  night_deaths: "night_deaths",
  night_peaceful: "night_peaceful",
  vote_out: "vote_out",
  vote_none: "vote_none",
  vote_runoff: "vote_runoff",
  hunter_shot: "hunter_shot",
  hunter_pass: "hunter_pass",
  winner_good: "winner_good",
  winner_werewolf: "winner_werewolf",
  winner_civilian: "winner_civilian",
  winner_undercover: "winner_undercover",
};

/** How long one effect stays; the next one in the queue follows right after. */
export const EFFECT_MS = 3600;
export const EFFECT_REDUCED_MS = 2200;

function publicState(game: GameView | null) {
  const play = game?.play;
  if (game?.stage === "lobby" || !play || (play.kind !== "werewolf" && play.kind !== "undercover")) {
    return null;
  }
  return { gameId: game.gameId, phase: play.phase as string, log: play.log, kind: play.kind };
}

export function useGameEffects(game: GameView | null, reducedMotion: boolean): GameEffect | null {
  const [queue, setQueue] = useState<GameEffect[]>([]);
  const [current, setCurrent] = useState<GameEffect | null>(null);
  const seen = useRef<{ gameId: string; logIds: Set<string>; phase: string } | null>(null);

  const state = publicState(game);
  const gameId = state?.gameId ?? null;
  const phase = state?.phase ?? null;
  const logKey = state?.log.map((entry) => entry.id).join(",") ?? "";

  useEffect(() => {
    if (!state) {
      seen.current = null;
      return;
    }
    // The first look at a match (or a reload in the middle of it) shows nothing: it is history.
    if (!seen.current || seen.current.gameId !== state.gameId) {
      seen.current = {
        gameId: state.gameId,
        logIds: new Set(state.log.map((entry) => entry.id)),
        phase: state.phase,
      };
      return;
    }
    const fresh: GameEffect[] = [];
    const nightPhase = (p: string) => p.startsWith("night_");
    if (
      state.kind === "werewolf" &&
      nightPhase(state.phase) &&
      !nightPhase(seen.current.phase) &&
      seen.current.phase !== "role_reveal"
    ) {
      fresh.push({ id: `fall-${state.log.length}-${state.phase}`, kind: "night_fall", names: [] });
    }
    for (const entry of state.log) {
      if (seen.current.logIds.has(entry.id)) continue;
      seen.current.logIds.add(entry.id);
      const kind = LOG_EFFECTS[entry.key];
      if (kind) fresh.push({ id: `${state.gameId}-${entry.id}`, kind, names: entry.names });
    }
    seen.current.phase = state.phase;
    if (fresh.length > 0) setQueue((q) => [...q, ...fresh]);
    // The log key and phase are the only inputs that matter.
  }, [gameId, phase, logKey]);

  useEffect(() => {
    if (current || queue.length === 0) return;
    setCurrent(queue[0]!);
    setQueue((q) => q.slice(1));
  }, [current, queue]);

  useEffect(() => {
    if (!current) return;
    const id = window.setTimeout(
      () => setCurrent(null),
      reducedMotion ? EFFECT_REDUCED_MS : EFFECT_MS
    );
    return () => window.clearTimeout(id);
  }, [current, reducedMotion]);

  return current;
}
