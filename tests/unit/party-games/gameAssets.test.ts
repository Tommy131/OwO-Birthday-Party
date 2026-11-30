import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  GAME_BACKGROUNDS,
  GAME_BGM_TRACKS,
  GAME_CARD_BACK_URL,
  GAME_SFX_CLIPS,
  UNDERCOVER_ROLE_ASSETS,
  WEREWOLF_ROLE_ASSETS,
  resolveBackdropForState,
  resolveBgmForState,
  resolvePhaseSfx,
} from "@modules/party-games/domain/gameAssets";

const PUBLIC_ROOT = path.resolve(__dirname, "../../../public");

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

    expect(resolveBackdropForState("werewolf", "dawn_announce")).toBe("werewolf_day");
    expect(resolveBgmForState("werewolf", "dawn_announce")).toBe("werewolf_day");

    expect(resolveBackdropForState("undercover")).toBe("undercover_lounge");
    expect(resolveBgmForState("undercover")).toBe("undercover");

    expect(resolveBackdropForState("missions")).toBe("missions_party");
    expect(resolveBackdropForState("trivia")).toBe("trivia_stage");
    expect(resolveBgmForState("trivia")).toBe("party_upbeat");

    expect(resolvePhaseSfx("werewolf", "night_guard", "night_wolf")).toBe("wolf_howl");
    expect(resolvePhaseSfx("werewolf", "night_wolf", "night_seer")).toBe("seer_chime");
    expect(resolvePhaseSfx("werewolf", "night_witch", "dawn_announce")).toBe("dawn_bell");
    expect(resolvePhaseSfx("werewolf", "day_discuss", "day_vote")).toBe("vote_gavel");
    expect(resolvePhaseSfx("werewolf", "vote_result", "game_over")).toBe("victory");
    expect(resolvePhaseSfx("werewolf", "night_guard", "night_guard")).toBeNull();
  });
});
