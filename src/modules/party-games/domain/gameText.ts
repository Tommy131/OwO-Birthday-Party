/** Locale keys derived from a game view: what the narrator says and what the viewer should do. */
import type { GameKind, GameView } from "@domain/gameViews";
import type { TextRef } from "@domain/narration";

export { narrationFor, type TextRef } from "@domain/narration";

export const GAME_TITLE_KEYS: Record<GameKind, string> = {
  werewolf: "games.werewolf",
  undercover: "games.undercover",
  draw_guess: "games.draw_guess",
  draw_chain: "games.draw_chain",
  co_draw: "games.co_draw",
  trivia: "games.trivia",
};

export const GAME_DESC_KEYS: Record<GameKind, string> = {
  werewolf: "games.werewolfDesc",
  undercover: "games.undercoverDesc",
  draw_guess: "games.draw_guessDesc",
  draw_chain: "games.draw_chainDesc",
  co_draw: "games.co_drawDesc",
  trivia: "games.triviaDesc",
};

/** Personal "what to do now" hint for a player. */
export function guidanceFor(game: GameView, viewerId: string): TextRef | null {
  const play = game.play;
  if (!play) return null;
  if (!game.seated) return { key: "games.guide.spectator" };
  if (play.kind === "draw_guess") {
    if (play.phase === "game_over") return null;
    if (play.phase === "round_reveal") return { key: "games.guide.draw_guess.reveal" };
    if (play.phase === "gallery_vote") return { key: "games.guide.gallery_vote" };
    if (play.phase === "choosing") {
      return { key: play.wordChoices ? "games.guide.draw_guess.choose" : "games.guide.waitOthers" };
    }
    if (play.canDraw) return { key: "games.guide.draw_guess.draw" };
    return { key: play.canGuess ? "games.guide.draw_guess.guess" : "games.guide.draw_guess.solved" };
  }
  if (play.kind === "draw_chain") {
    if (play.phase === "game_over") return null;
    if (play.phase === "reveal") return { key: "games.guide.draw_chain.reveal" };
    if (play.phase === "gallery_vote") return { key: "games.guide.gallery_vote" };
    if (play.myAssignment?.submitted) return { key: "games.guide.waitOthers" };
    return { key: `games.guide.draw_chain.${play.phase}` };
  }
  if (play.kind === "co_draw") {
    return play.phase === "creating" ? { key: "games.guide.co_draw.creating" } : null;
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
