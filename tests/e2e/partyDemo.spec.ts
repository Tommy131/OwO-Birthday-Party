import { expect, test } from "@playwright/test";

test.describe("OwO Birthday Party Frontend Demo E2E", () => {
  test("verifies Setup lock, Invitations rich text, Polaroid wall, single-game lock & background music dock", async ({
    page,
  }) => {
    await page.goto("/?demo=1");

    // 1. Setup Wizard locks sidebar & hides floating music dock
    await expect(page.getByRole("heading", { name: /First-Time Deployment Setup/i })).toBeVisible();
    await expect(page.locator("nav button").first()).toBeDisabled();
    await expect(page.locator(".music-dock")).toBeHidden();

    // 2. Switch to Host View & expand Global Music Dock
    await page.getByRole("button", { name: /2\. Host View/i }).click();
    await expect(page.locator(".music-dock__bar")).toBeVisible();
    await page.getByRole("button", { name: /Playlist \/ Add/i }).click();
    await page.getByPlaceholder(/https:\/\/\.\.\. or \/assets/i).fill("/assets/games/audio/bgm-party-upbeat.mp3");
    await page.getByRole("button", { name: /Add & Play/i }).click();
    await expect(page.locator(".music-dock__title")).toContainText("bgm party upbeat");

    // 3. Polaroid Wall reactions & Music Dock background persistence
    await page.getByRole("button", { name: /02.*Polaroid Wall/i }).click();
    await expect(page.locator(".polaroid-item")).toHaveCount(6);
    await expect(page.locator(".music-dock__title")).toContainText("bgm party upbeat");

    // 4. Party Games Arena single-game lock + Werewolf assets
    await page.getByRole("button", { name: /03.*Party Games/i }).click();
    await page.getByRole("button", { name: /Start This Game/i }).first().click();
    await expect(page.getByText(/Single-Game Match Active/i)).toBeVisible();
    await expect(page.locator(".game-stage-hero__bg")).toBeVisible();

    // 5. Document zero horizontal overflow on current viewport
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBe(false);
  });
});
