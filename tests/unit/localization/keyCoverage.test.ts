import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GAME_KINDS } from "@domain/gameViews";
import { TUTORIALS } from "@modules/party-games/tutorial/tutorialScripts";

const ROOT = path.resolve(__dirname, "../../..");
const LOCALES = ["en", "zh-CN", "de", "id"] as const;
const dictionaries = LOCALES.map(
  (locale) =>
    JSON.parse(
      fs.readFileSync(path.join(ROOT, "locales", `${locale}.json`), "utf8")
    ) as Record<string, string>
);

function sources(dir: string): string {
  return fs
    .readdirSync(path.join(ROOT, dir), { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file))
    .map((file) => fs.readFileSync(path.join(ROOT, dir, file), "utf8"))
    .join("\n");
}

function missing(keys: Iterable<string>): string[] {
  return [...new Set(keys)].filter((key) => dictionaries.some((dict) => !dict[key]));
}

describe("Locale coverage", () => {
  it("translates every error key the server can send", () => {
    const code = sources("server");
    const literal = [
      ...code.matchAll(/(?:appError\(\s*"[A-Z_]+",\s*|messageKey:\s*(?:[^"\n]*\?\s*)?)"([a-zA-Z.]+)"/g),
    ].map((m) => m[1]!);
    const reasons = [
      "notPlayer", "wrongPhase", "invalidTarget", "alreadyDone", "notYourTurn",
      "potionUnavailable", "invalidAction", "notInLobby", "lobbyFull", "notEnoughPlayers",
      "contentMissing", "controlForbidden", "noneActive", "alreadyActive", "staleAction",
      "noReport",
    ].map((reason) => `games.error.${reason}`);
    expect(literal.length).toBeGreaterThan(40);
    expect(missing([...literal, ...reasons])).toEqual([]);
  });

  it("translates every literal key used by the client", () => {
    const used = [
      ...sources("src").matchAll(
        /\bt\(\s*(?:locale,\s*)?"([a-zA-Z]+\.[A-Za-z0-9_.]+)"/g
      ),
    ].map((m) => m[1]!);
    expect(used.length).toBeGreaterThan(150);
    expect(missing(used)).toEqual([]);
  });

  it("has a title and body for every tutorial step of every game", () => {
    const keys = GAME_KINDS.flatMap((kind) =>
      TUTORIALS[kind].flatMap((step) => [step.titleKey, step.bodyKey])
    );
    expect(keys.length).toBeGreaterThan(40);
    expect(missing(keys)).toEqual([]);
  });

  it("covers every phase, log entry and narration of the engines", () => {
    const phases = [
      "role_reveal", "night_guard", "night_wolf", "night_seer", "night_witch", "hunter_shot", "day_discuss",
      "day_vote", "peek", "clue", "vote", "game_over",
    ];
    const logs = [
      "night_deaths", "night_peaceful", "vote_runoff", "vote_none", "vote_out", "hunter_pass",
      "hunter_shot", "winner_good", "winner_werewolf", "winner_civilian", "winner_undercover",
    ];
    const notes = [
      "wolf_pack", "wolf_alone", "wolf_attacked", "wolf_no_target", "guard_protected",
      "guard_skipped", "seer_wolf", "seer_good", "witch_saved", "witch_poisoned", "witch_passed",
    ];
    const prompts = [
      "guard_protect", "wolf_vote", "seer_check", "witch_act", "hunter_shoot", "ready",
      "day_vote", "peek_done", "clue", "vote",
    ];
    const narrations = [
      ...phases.slice(0, 8).map((p) => `werewolf.${p}`),
      "werewolf.dawnDeaths", "werewolf.dawnPeaceful", "werewolf.goodWins",
      "werewolf.werewolfWins", "undercover.peek", "undercover.clue", "undercover.vote",
      "undercover.civilianWins", "undercover.undercoverWins", "trivia.question",
      "trivia.reveal", "trivia.game_over", "missions.active", "missions.game_over", "lobby",
      "runoff",
    ];
    expect(
      missing([
        ...phases.map((p) => `games.phase.${p}`),
        ...logs.map((l) => `games.log.${l}`),
        ...notes.map((n) => `games.note.${n}`),
        "games.guide.confirmRole",
        ...prompts.map((p) => `games.guide.${p}`),
        ...narrations.map((n) => `games.narrate.${n}`),
      ])
    ).toEqual([]);
  });
});
