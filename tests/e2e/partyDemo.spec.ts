import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("OwO Birthday Party Frontend Demo E2E", () => {
  test("verifies Setup lock, Invitations OSM address, Polaroid wall, single-game lock, shared player, Spotify Jam, mobile layout & WCAG AA", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    await page.goto("/?demo=1");

    // 1. Setup Wizard locks sidebar & hides floating music dock
    await expect(page.getByRole("heading", { name: /First-Time Deployment Setup/i })).toBeVisible();
    await expect(page.locator("nav button").first()).toBeDisabled();
    await expect(page.locator(".music-dock")).toBeHidden();

    // 2. Switch to Host View & verify Lobby + Global Music Dock + WCAG 2.0 AA accessibility
    await page.getByRole("button", { name: /2\. Host View/i }).click();
    await expect(page.getByText(/BDAY26/)).toBeVisible();
    await expect(page.locator(".music-dock__bar")).toBeVisible();
    await expect(page.locator(".party-intro-stage")).toHaveCount(0);
    await page.waitForTimeout(550);

    const axeResults = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    const seriousViolations = axeResults.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious"
    );
    expect(seriousViolations).toEqual([]);

    // 2b. Shared party playlist: add by URL, claim this device as the sound output, play
    const audio = page.locator(".music-dock audio");
    await page.getByRole("button", { name: /Playlist \/ Add/i }).click();
    await page.getByPlaceholder(/https:\/\/\.\.\. or \/assets/i).fill("/assets/games/audio/bgm-party-upbeat.mp3");
    await page.getByRole("button", { name: "Add to Playlist" }).click();
    await expect(page.locator(".music-track-row")).toHaveCount(6);

    // Nothing sounds until a device is chosen
    await expect(page.getByText("No device is playing sound").first()).toBeVisible();
    expect(await audio.evaluate((el: HTMLAudioElement) => el.paused)).toBe(true);
    await page.getByRole("button", { name: /bgm party upbeat/i }).first().click();
    await expect(page.getByRole("status").filter({ hasText: "Sound plays on this device" })).toBeVisible();
    await expect(page.locator(".music-dock__title")).toContainText("bgm party upbeat");
    await expect.poll(() => audio.evaluate((el: HTMLAudioElement) => el.paused)).toBe(false);

    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await expect.poll(() => audio.evaluate((el: HTMLAudioElement) => el.paused)).toBe(true);
    await page.getByRole("button", { name: "Stop sound on this device" }).click();
    await expect(page.getByRole("status").filter({ hasText: "No device is playing sound" })).toBeVisible();

    // 2c. Spotify is Jam only: no embedded player, only a host-managed invite link
    await page.getByRole("tab", { name: "Spotify Jam" }).click();
    await expect(page.getByText(/No Spotify Jam yet/i)).toBeVisible();
    await expect(page.locator("iframe[src*='spotify']")).toHaveCount(0);
    const jamInput = page.getByPlaceholder(/spotify\.link/i);
    await jamInput.fill("https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M");
    await page.getByRole("button", { name: "Share Jam" }).click();
    await expect(page.getByRole("alert")).toContainText(/Jam invite link/i);
    await jamInput.fill("https://spotify.link/partyJam2026");
    await page.getByRole("button", { name: "Share Jam" }).click();
    await expect(page.locator(".spotify-qr-img")).toHaveAttribute("src", /^data:image\/png/);
    await expect(page.locator(".spotify-qr-url")).toHaveText("https://spotify.link/partyJam2026");
    await page.getByRole("button", { name: /Collapse/i }).click();

    // 3. Invitations module shows detailed OSM address instead of placeholder
    await page.getByRole("button", { name: /Invitations/i }).first().click();
    await expect(page.getByText(/Marienplatz 1, Altstadt-Lehel/i).first()).toBeVisible();

    // 4. Polaroid Wall reactions & Music Dock background persistence
    await page.getByRole("button", { name: /Polaroid Wall/i }).first().click();
    await expect(page.locator(".polaroid-item")).toHaveCount(6);
    await expect(page.locator(".music-dock__title")).toContainText("bgm party upbeat");
    const firstReactBtn = page.locator(".polaroid-react-btn").first();
    await firstReactBtn.click();
    await expect(firstReactBtn).toHaveAttribute("aria-pressed", "true");

    // 5. TV Stage renders Spotify Scan QR Jukebox card
    await page.getByRole("button", { name: /TV Stage/i }).first().click();
    await expect(page.getByRole("heading", { name: /Now Playing & Spotify Jam/i })).toBeVisible();
    await expect(page.locator(".spotify-qr-url")).toHaveText("https://spotify.link/partyJam2026");

    // 6. Party Games Arena single-game lock, Werewolf cards & Missions catalog
    await page.getByRole("button", { name: /Party Games/i }).first().click();
    await page.getByRole("button", { name: /Start This Game/i }).first().click();
    await expect(page.getByText(/Single-Game Match Active/i)).toBeVisible();
    await expect(page.locator(".game-stage-hero__bg")).toBeVisible();
    await expect(page.getByRole("button", { name: /Hold to Peek Secret Card/i })).toBeVisible();

    // Unlock arena via ConfirmModal
    await page.getByRole("button", { name: /End Current Game/i }).click();
    await page.locator(".party-modal").getByRole("button", { name: /End Current Game/i }).click();
    await expect(page.getByText(/Single-Game Match Active/i)).toBeHidden();

    // Start Missions & check 4th externalized catalog item
    await page.getByRole("button", { name: /Start This Game/i }).nth(2).click();
    await expect(page.getByText(/Birthday Toast Snapshot/i)).toBeVisible();

    // 7. Switch to Guest View
    await page.getByRole("button", { name: /3\. Guest View/i }).click();
    await expect(page.getByText(/Signed in as Lina \(Guest\)/i)).toBeVisible();

    // Guests see the shared player but cannot control it until the host allows it
    await expect(page.getByRole("button", { name: "Play", exact: true })).toBeDisabled();

    // 8. Zero horizontal overflow & zero console errors
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBe(false);
    expect(consoleErrors).toEqual([]);
  });
});
