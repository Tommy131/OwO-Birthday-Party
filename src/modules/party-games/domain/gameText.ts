/** Locale keys derived from a game view: what the narrator says and what the viewer should do. */
import type { GameKind, GameView } from "@domain/gameViews";

export const GAME_TITLE_KEYS: Record<GameKind, string> = {
  werewolf: "games.werewolf",
  undercover: "games.undercover",
  missions: "games.missions",
  trivia: "games.trivia",
};

export const GAME_DESC_KEYS: Record<GameKind, string> = {
  werewolf: "games.werewolfDesc",
  undercover: "games.undercoverDesc",
  missions: "games.missionsDesc",
  trivia: "games.triviaDesc",
};

export interface TextRef {
  key: string;
  params?: Record<string, string | number>;
}

/** Public announcement for the current moment; safe to read aloud on the TV. */
export function narrationFor(game: GameView): TextRef {
  const play = game.play;
  if (!play) {
    return { key: "games.narrate.lobby" };
  }
  if (play.kind === "werewolf") {
    if (play.phase === "game_over") {
      return { key: `games.narrate.werewolf.${play.winner ?? "good"}Wins` };
    }
    const lastDawn = [...play.log]
      .reverse()
      .find((l) => l.key === "night_deaths" || l.key === "night_peaceful");
    if (play.phase === "day_discuss") {
      const speaker = play.players.find((p) => p.userId === play.speech?.currentUserId);
      const name = speaker?.name ?? "";
      const first = play.speech?.order[0] === play.speech?.currentUserId;
      if (first && lastDawn) {
        return lastDawn.names.length > 0
          ? {
              key: "games.narrate.werewolf.dawnDeathsSpeaker",
              params: { names: lastDawn.names.join(", "), name },
            }
          : { key: "games.narrate.werewolf.dawnPeacefulSpeaker", params: { name } };
      }
      return { key: "games.narrate.werewolf.speaker", params: { name } };
    }
    if (play.phase === "day_vote" && play.voteRound === 2) {
      return { key: "games.narrate.runoff" };
    }
    return { key: `games.narrate.werewolf.${play.phase}`, params: { round: play.round } };
  }
  if (play.kind === "undercover") {
    if (play.phase === "game_over") {
      return { key: `games.narrate.undercover.${play.winner ?? "civilian"}Wins` };
    }
    if (play.phase === "clue") {
      const speaker = play.players.find((p) => p.userId === play.currentSpeakerId);
      return { key: "games.narrate.undercover.clue", params: { name: speaker?.name ?? "" } };
    }
    if (play.phase === "vote" && play.voteRound === 2) {
      return { key: "games.narrate.runoff" };
    }
    return { key: `games.narrate.undercover.${play.phase}` };
  }
  if (play.kind === "trivia") {
    return play.phase === "game_over"
      ? { key: "games.narrate.trivia.game_over" }
      : { key: `games.narrate.trivia.${play.phase}`, params: { number: play.questionNumber } };
  }
  return { key: `games.narrate.missions.${play.phase}` };
}

/** Personal "what to do now" hint for a player. */
export function guidanceFor(game: GameView, viewerId: string): TextRef | null {
  const play = game.play;
  if (!play) return null;
  if (!game.seated) return { key: "games.guide.spectator" };
  if (play.kind === "missions") {
    return play.phase === "active" ? { key: "games.guide.missions" } : null;
  }
  if (play.kind === "trivia") {
    if (play.phase === "question") {
      return { key: play.canAnswer ? "games.guide.triviaAnswer" : "games.guide.waitOthers" };
    }
    return play.phase === "reveal" ? { key: "games.guide.waitHost" } : null;
  }
  if (play.phase === "game_over") return null;
  if (play.prompt) {
    if (play.kind === "werewolf" && play.phase === "role_reveal") {
      return { key: play.prompt.submitted ? "games.guide.waitOthers" : "games.guide.confirmRole" };
    }
    return { key: `games.guide.${play.prompt.action}` };
  }
  if (play.players.some((p) => p.userId === viewerId && !p.alive)) {
    return { key: "games.guide.eliminated" };
  }
  if (play.kind === "werewolf" && play.phase === "day_discuss") {
    const speaker = play.players.find((p) => p.userId === play.speech?.currentUserId);
    return { key: "games.guide.listenTo", params: { name: speaker?.name ?? "" } };
  }
  if (play.kind === "werewolf" && play.phase.startsWith("night_")) {
    return { key: "games.guide.nightWait" };
  }
  return { key: "games.guide.waitOthers" };
}
