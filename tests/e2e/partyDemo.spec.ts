import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("OwO Birthday Party Frontend Demo E2E", () => {
  test("verifies Setup lock, Invitations OSM address, Polaroid wall, single-game lock, music dock, Spotify QR jukebox, mobile layout & WCAG AA", async ({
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

    // 2b. Test Local Music Dock URL add
    await page.getByRole("button", { name: /Playlist \/ Add/i }).click();
    await page.getByPlaceholder(/https:\/\/\.\.\. or \/assets/i).fill("/assets/games/audio/bgm-party-upbeat.mp3");
    await page.getByRole("button", { name: /Add & Play/i }).click();
    await expect(page.locator(".music-dock__title")).toContainText("bgm party upbeat");
    await page.getByRole("button", { name: /Collapse/i }).click();

    // 2c. Open Spotify QR Jukebox: defaults to public Spotify App / Jam URL + official Spotify Code SVG (no 127.0.0.1), supports binding Jam link & LAN Web Queue origin
    // Phones collapse the dock to play + playlist, so Spotify is reached through the drawer tab.
    if (page.viewportSize()!.width < 650) {
      await page.getByRole("button", { name: /Playlist \/ Add/i }).click();
      await page.getByRole("tab", { name: /Spotify/i }).click();
    } else {
      await page.getByRole("button", { name: /^Spotify QR$/i }).click();
    }
    await expect(page.locator(".spotify-qr-img")).toHaveAttribute("src", /^data:image\/png/);
    await expect(page.locator(".spotify-qr-url")).toContainText("https://open.spotify.com/track/");
    await expect(page.locator(".spotify-code-img")).toHaveAttribute(
      "src",
      /^https:\/\/scannables\.scdn\.co\/uri\/plain\/svg\//
    );

    // Bind a real Spotify Jam short link -> updates QR target URL live
    await page
      .getByPlaceholder(/spotify\.link/i)
      .fill("https://spotify.link/partyJam2026");
    await page.getByRole("button", { name: /Update Party QR/i }).click();
    await expect(page.locator(".spotify-qr-url")).toContainText("https://spotify.link/partyJam2026");

    // Check Web Queue mode detects loopback 127.0.0.1 warning & clears when LAN/HTTPS URL is provided
    await page.getByRole("tab", { name: /Room Web Jukebox QR/i }).click();
    await expect(page.locator(".spotify-loopback-warn")).toBeVisible();
    await page.locator("#spotify-lan-origin-input").fill("https://party.example.com");
    await expect(page.locator(".spotify-loopback-warn")).toBeHidden();
    await expect(page.locator(".spotify-qr-url")).toContainText("https://party.example.com/?demo=1&spotify=1");

    await expect(page.locator(".spotify-embed-iframe")).toBeVisible();
    await page
      .getByPlaceholder(/open\.spotify\.com\/track/i)
      .fill("https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT");
    await page.getByPlaceholder(/Song title/i).fill("Never Gonna Give You Up");
    await page.getByRole("button", { name: /Add to Spotify Queue/i }).click();
    await expect(page.locator(".spotify-queue-list")).toContainText("Never Gonna Give You Up");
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
    await expect(page.getByRole("heading", { name: /Scan QR to Queue Spotify Songs/i })).toBeVisible();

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

    // 8. Zero horizontal overflow & zero console errors
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBe(false);
    expect(consoleErrors).toEqual([]);
  });
});
