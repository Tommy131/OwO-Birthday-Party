/**
 * What is said aloud for a match: shared by the phones, the shared screen and the server, which
 * renders and caches the same sentences. Only public information belongs here.
 */
import type { GameView } from "./gameViews.js";
import type { LocalizedTextMap } from "./types.js";

export interface TextRef {
  key: string;
  params?: Record<string, string | number>;
}

/** One sentence to speak: a locale string, or data that already carries its translations. */
export type SpokenPart = TextRef | { text: LocalizedTextMap };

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
  if (play.kind === "draw_guess") {
    if (play.phase === "game_over") {
      return { key: "games.narrate.draw_guess.game_over" };
    }
    if (play.phase === "gallery_vote") {
      return { key: "games.narrate.gallery_vote" };
    }
    if (play.phase === "round_reveal") {
      return play.solvers.length > 0
        ? {
            key: "games.narrate.draw_guess.round_solved",
            params: { count: play.solvers.length },
          }
        : { key: "games.narrate.draw_guess.round_timeout", params: { name: play.drawerName } };
    }
    return {
      key: `games.narrate.draw_guess.${play.phase}`,
      params: { name: play.drawerName, round: play.round },
    };
  }
  if (play.kind === "draw_chain") {
    if (play.phase === "game_over") {
      return { key: "games.narrate.draw_chain.game_over" };
    }
    if (play.phase === "reveal") {
      return {
        key: "games.narrate.draw_chain.reveal",
        params: { current: play.revealBookIndex + 1, total: play.totalBooks },
      };
    }
    if (play.phase === "gallery_vote") {
      return { key: "games.narrate.gallery_vote" };
    }
    return {
      key: `games.narrate.draw_chain.${play.phase}`,
      params: { step: play.stepNumber, total: play.totalSteps },
    };
  }
  if (play.kind === "co_draw") {
    return {
      key:
        play.phase === "game_over"
          ? "games.narrate.co_draw.game_over"
          : "games.narrate.co_draw.creating",
    };
  }
  return play.phase === "game_over"
    ? { key: "games.narrate.trivia.game_over" }
    : { key: `games.narrate.trivia.${play.phase}`, params: { number: play.questionNumber } };
}

/** The announcement, plus the content read out with it (quiz question, drawing theme). */
export function spokenParts(game: GameView): SpokenPart[] {
  const parts: SpokenPart[] = [narrationFor(game)];
  const play = game.play;
  if (play?.kind === "trivia" && play.phase === "question" && play.question) {
    parts.push({ text: play.question.question });
  }
  if (play?.kind === "co_draw" && play.phase === "creating") {
    parts.push({ text: play.theme.title });
  }
  return parts;
}
