import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  GAME_BACKGROUNDS,
  GAME_BGM_TRACKS,
  GAME_CARD_BACK_URL,
  GAME_SFX_CLIPS,
  UNDERCOVER_CARD_BACK_URL,
  UNDERCOVER_ROLE_ASSETS,
  UNDERCOVER_WORD_CARD_URL,
  WEREWOLF_ROLE_ASSETS,
  resolveBackdropForState,
  resolveBgmForState,
  resolvePhaseSfx,
} from "@modules/party-games/domain/gameAssets";

const PUBLIC_ROOT = path.resolve(__dirname, "../../../public");
const DATA_ROOT = path.resolve(__dirname, "../../../data/games");

function assertPublicAssetExists(publicUrl: string): void {
  expect(publicUrl.startsWith("/")).toBe(true);
  const absPath = path.join(PUBLIC_ROOT, publicUrl.slice(1));
  expect(fs.existsSync(absPath), `Missing static asset on disk: ${absPath}`).toBe(true);
  const stat = fs.statSync(absPath);
  expect(stat.size, `Empty static asset on disk: ${absPath}`).toBeGreaterThan(1000);
}

describe("Party Games Realistic Textures & Audio Assets", () => {
  it("resolves every portrait, card-back, backdrop, BGM, and SFX path to non-empty files under public/", () => {
    assertPublicAssetExists(GAME_CARD_BACK_URL);
    assertPublicAssetExists(UNDERCOVER_CARD_BACK_URL);
    assertPublicAssetExists(UNDERCOVER_WORD_CARD_URL);

    for (const meta of Object.values(WEREWOLF_ROLE_ASSETS)) {
      assertPublicAssetExists(meta.imageUrl);
    }
    for (const meta of Object.values(UNDERCOVER_ROLE_ASSETS)) {
      assertPublicAssetExists(meta.imageUrl);
    }
    for (const url of Object.values(GAME_BACKGROUNDS)) {
      assertPublicAssetExists(url);
    }
    for (const track of Object.values(GAME_BGM_TRACKS)) {
      assertPublicAssetExists(track.url);
    }
    for (const clip of Object.values(GAME_SFX_CLIPS)) {
      assertPublicAssetExists(clip);
    }
  });

  it("maps game phases to matching backdrops, BGM tracks, and phase-transition SFX", () => {
    expect(resolveBgmForState(null)).toBe("lobby");
    expect(resolveBackdropForState(null)).toBe("missions_party");

    expect(resolveBackdropForState("werewolf", "night_wolf")).toBe("werewolf_night");
    expect(resolveBgmForState("werewolf", "night_wolf")).toBe("werewolf_night");

    expect(resolveBackdropForState("werewolf", "day_discuss")).toBe("werewolf_day");
    expect(resolveBgmForState("werewolf", "day_discuss")).toBe("werewolf_day");

    expect(resolveBackdropForState("undercover")).toBe("undercover_lounge");
    expect(resolveBackdropForState("undercover", "peek")).toBe("undercover_lounge");
    expect(resolveBackdropForState("undercover", "clue")).toBe("undercover_lounge");
    expect(resolveBackdropForState("undercover", "vote")).toBe("undercover_vote");
    expect(resolveBackdropForState("undercover", "game_over")).toBe("undercover_vote");

    expect(resolveBgmForState("undercover")).toBe("undercover");
    expect(resolveBgmForState("undercover", "clue")).toBe("undercover");
    expect(resolveBgmForState("undercover", "vote")).toBe("undercover_vote");

    expect(resolveBackdropForState("missions")).toBe("missions_party");
    expect(resolveBackdropForState("trivia")).toBe("trivia_stage");
    expect(resolveBgmForState("trivia")).toBe("party_upbeat");

    expect(resolvePhaseSfx("werewolf", "night_guard", "night_wolf")).toBe("wolf_howl");
    expect(resolvePhaseSfx("werewolf", "night_wolf", "night_seer")).toBe("seer_chime");
    expect(resolvePhaseSfx("werewolf", "night_witch", "day_discuss")).toBe("dawn_bell");
    expect(resolvePhaseSfx("werewolf", "day_discuss", "day_vote")).toBe("vote_gavel");
    expect(resolvePhaseSfx("werewolf", "day_vote", "game_over")).toBe("victory");
    expect(resolvePhaseSfx("werewolf", "night_guard", "night_guard")).toBeNull();

    expect(resolvePhaseSfx("undercover", "peek", "clue")).toBe("clue_turn");
    expect(resolvePhaseSfx("undercover", "clue", "vote")).toBe("vote_gavel");
    expect(resolvePhaseSfx("undercover", "vote", "game_over")).toBe("spy_reveal");
    expect(resolvePhaseSfx("undercover", "clue", "clue")).toBeNull();
  });

  it("provides a rich, schema-valid 4-language undercover word pack", () => {
    const raw = fs.readFileSync(path.join(DATA_ROOT, "undercover-words.json"), "utf8");
    const parsed = JSON.parse(raw) as {
      schemaVersion: number;
      pairs: Array<{
        id: string;
        category: string;
        civilian: Record<string, string>;
        undercover: Record<string, string>;
        why?: Record<string, string>;
        origin?: Record<string, string>;
        sourceUrl?: string;
      }>;
    };
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.pairs.length).toBe(34);

    const ids = new Set<string>();
    const categories = new Set(["food", "party", "travel", "daily", "culture", "meme"]);
    for (const pair of parsed.pairs) {
      expect(pair.id).toMatch(/^[a-z0-9-]+$/);
      expect(ids.has(pair.id)).toBe(false);
      ids.add(pair.id);
      expect(categories.has(pair.category)).toBe(true);
      for (const locale of ["en", "zh-CN", "de", "id"]) {
        expect(pair.civilian[locale]?.trim().length).toBeGreaterThan(0);
        expect(pair.undercover[locale]?.trim().length).toBeGreaterThan(0);
        expect(pair.why?.[locale]?.trim().length).toBeGreaterThan(0);
        expect(pair.origin?.[locale]?.trim().length).toBeGreaterThan(0);
      }
      if (pair.sourceUrl !== undefined) {
        expect(pair.sourceUrl).toMatch(/^https:\/\//);
      }
    }
  });
});
