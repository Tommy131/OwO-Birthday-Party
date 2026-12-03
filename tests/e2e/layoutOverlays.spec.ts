import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { expect, expectNoHorizontalOverflow, makePng, openModule, showMusicDock, test, type App } from "./support/fixtures.js";

const MOBILE_MAX_WIDTH = 649;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A signed-in host inside a room that holds one photo and one invitation. */
async function openHostView(app: App, prepare?: (page: Page) => Promise<void>): Promise<Page> {
  const code = await app.party.openRoom([]);
  await app.party.call(app.party.host, "POST", `/api/rooms/${code}/photos`, {
    imageBase64: `data:image/png;base64,${makePng(320, 240).toString("base64")}`,
    captionText: "Cake",
    wishOriginal: "Happy birthday!",
    naturalWidth: 320,
    naturalHeight: 240,
  });
  const labels = { en: "Party", "zh-CN": "派对", de: "Party", id: "Pesta" };
  await app.party.call(app.party.host, "POST", "/api/invitations", {
    eventTitle: labels,
    eventTimeUtc: "2026-12-05T18:00:00.000Z",
    location: "Marienplatz 1",
    locationCity: "Munich",
    welcomeMessage: labels,
  });
  const page = await app.openAs(app.party.host, { reducedMotion: "no-preference" });
  if (prepare) {
    await prepare(page);
    await page.reload();
  }
  await expect(page.getByText(code, { exact: true })).toBeVisible();
  await expect(page.locator(".party-intro-stage")).toHaveCount(0);
  return page;
}

async function boxOf(locator: Locator): Promise<Box> {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  return box as Box;
}

function intersects(a: Box, b: Box): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

/** On phones fullscreen and export sit behind the toolbar's overflow button. */
async function openWallMore(page: Page): Promise<void> {
  const more = page.getByRole("button", { name: "More wall actions" });
  if (await more.isVisible()) await more.click();
}

/** True when every viewport corner hit-tests into the given layer. */
async function coversViewportCorners(page: Page, selector: string): Promise<boolean> {
  return page.evaluate((target) => {
    const right = document.documentElement.clientWidth - 2;
    const bottom = window.innerHeight - 2;
    return [
      [2, 2],
      [right, 2],
      [2, bottom],
      [right, bottom],
    ].every(([x, y]) => Boolean(document.elementFromPoint(x!, y!)?.closest(target)));
  }, selector);
}

async function expectFillsViewport(page: Page, selector: string): Promise<void> {
  const viewport = page.viewportSize()!;
  await expect
    .poll(async () => {
      const box = await boxOf(page.locator(selector));
      return [box.x, box.y, box.height].map(Math.round);
    })
    .toEqual([0, 0, viewport.height]);
  expect(await coversViewportCorners(page, selector)).toBe(true);
}

test.describe("Overlay positioning", () => {
  test("fallback fullscreen wall covers the viewport and keeps a usable board", async ({
    app,
  }) => {
    // iPhone Safari has no element fullscreen: force the CSS fallback path.
    const page = await openHostView(app, (p) =>
      p.addInitScript(() => {
        Element.prototype.requestFullscreen = () => Promise.reject(new Error("unsupported"));
      })
    );
    await openModule(page, "Polaroid Wall");
    await page.getByRole("button", { name: "Free wall" }).click();
    await openWallMore(page);
    await page.getByRole("button", { name: "Full Screen Wall" }).click();

    await expectFillsViewport(page, ".polaroid-wall-stage--fullscreen");
    expect((await boxOf(page.locator(".polaroid-board"))).height).toBeGreaterThanOrEqual(320);

    await page.getByRole("button", { name: "Export Memory Album" }).click();
    await expectFillsViewport(page, ".party-modal-backdrop");
    await page.locator(".party-modal").getByRole("button", { name: "Cancel" }).click();

    await page.getByRole("button", { name: "Exit Full Screen" }).click();
    await expect(page.locator(".polaroid-wall-stage--fullscreen")).toHaveCount(0);
  });

  test("confirm dialog stays visible inside native fullscreen", async ({ app }) => {
    const page = await openHostView(app);
    await openModule(page, "Polaroid Wall");
    await page.getByRole("button", { name: "Free wall" }).click();
    await openWallMore(page);
    await page.getByRole("button", { name: "Full Screen Wall" }).click();
    await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);

    await page.getByRole("button", { name: "Export Memory Album" }).click();
    await expect(page.locator(".party-modal")).toBeVisible();
    expect(
      await page.evaluate(() =>
        Boolean(document.fullscreenElement?.querySelector(".party-modal-backdrop"))
      )
    ).toBe(true);

    await page.locator(".party-modal").getByRole("button", { name: "Cancel" }).click();
    await expect(page.locator(".party-modal")).toHaveCount(0);
  });

  test("confirm dialog on a scrolled page covers the viewport and its chrome", async ({
    app,
  }) => {
    const page = await openHostView(app);
    await openModule(page, "Invitations");
    await page.getByRole("button", { name: "Void / Delete" }).first().click();

    await expectFillsViewport(page, ".party-modal-backdrop");
    const viewport = page.viewportSize()!;
    const dialog = await boxOf(page.locator(".party-modal"));
    expect(dialog.y).toBeGreaterThanOrEqual(0);
    expect(dialog.y + dialog.height).toBeLessThanOrEqual(viewport.height);
    // Centred in the viewport, not in the page content.
    expect(Math.abs(dialog.y + dialog.height / 2 - viewport.height / 2)).toBeLessThan(2);
  });
});

test.describe("Photo wall height", () => {
  /** Empty space left under an element, measured from the bottom of the window. */
  async function gapBelow(page: Page, selector: string): Promise<number> {
    const box = await boxOf(page.locator(selector));
    return Math.round(page.viewportSize()!.height - (box.y + box.height));
  }

  for (const [width, height] of [
    [1440, 900],
    [2560, 1300],
    [1024, 1366],
  ] as const) {
    test(`wall reaches the bottom of a ${width}×${height} window`, async ({ app, isMobile }) => {
      test.skip(isMobile, "phones scroll below the toolbar and keep clear of the bottom bar");
      const page = await openHostView(app);
      await page.setViewportSize({ width, height });
      await openModule(page, "Polaroid Wall");

      // Only the page padding may remain under the board, and nothing may start scrolling.
      await expect.poll(() => gapBelow(page, ".polaroid-board")).toBeLessThanOrEqual(32);
      expect(await gapBelow(page, ".polaroid-board")).toBeGreaterThanOrEqual(0);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollHeight - document.documentElement.clientHeight
        )
      ).toBeLessThanOrEqual(0);

      // Opening the composer pushes the board down but keeps it usable.
      await page.getByRole("button", { name: "Snap & Post Polaroid" }).click();
      expect((await boxOf(page.locator(".polaroid-board"))).height).toBeGreaterThanOrEqual(360);
    });
  }

  test("an empty wall fills the window as well", async ({ app, isMobile }) => {
    test.skip(isMobile, "phones scroll below the toolbar and keep clear of the bottom bar");
    await app.party.openRoom([]);
    const page = await app.openAs(app.party.host);
    await openModule(page, "Polaroid Wall");
    await expect.poll(() => gapBelow(page, ".polaroid-empty")).toBeLessThanOrEqual(32);
  });

  test("phones keep a tall board", async ({ app, isMobile }) => {
    test.skip(!isMobile, "phone layout only");
    const page = await openHostView(app);
    await openModule(page, "Polaroid Wall");
    // A phone opens the scrolling list; the free wall is one tap away.
    await expect(page.locator(".polaroid-feed")).toBeVisible();
    await page.getByRole("button", { name: "Free wall" }).click();
    expect((await boxOf(page.locator(".polaroid-board"))).height).toBeGreaterThanOrEqual(560);
  });
});

test.describe("Music dock footprint", () => {
  test("collapsed dock stays out of the way and expands on demand", async ({ app }) => {
    const page = await openHostView(app);
    const viewport = page.viewportSize()!;
    const isMobile = viewport.width <= MOBILE_MAX_WIDTH;
    const bar = page.locator(".music-dock__bar");
    const volume = page.getByRole("slider", { name: "Music Volume" });

    if (isMobile) {
      // At rest only a narrow tab shows at the screen edge, clear of the bottom navigation.
      const tab = await boxOf(page.locator(".music-dock__peek"));
      expect(tab.width).toBeLessThanOrEqual(32);
      expect(intersects(tab, await boxOf(page.locator(".party-sidebar")))).toBe(false);
      await expect(bar).toBeHidden();
    }
    await showMusicDock(page);
    await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
    await expect(volume).toBeHidden();

    const collapsed = await boxOf(bar);
    if (isMobile) {
      expect(collapsed.width).toBeLessThanOrEqual(120);
      // Two buttons under the drag grip.
      expect(collapsed.height).toBeLessThanOrEqual(72);
      expect(intersects(collapsed, await boxOf(page.locator(".party-sidebar")))).toBe(false);
    } else {
      const main = await boxOf(page.locator(".party-main"));
      expect(collapsed.x + collapsed.width).toBeLessThanOrEqual(main.x);
      for (const navButton of await page.locator(".party-nav-btn").all()) {
        expect(intersects(collapsed, await boxOf(navButton))).toBe(false);
      }
    }

    const axeResults = await new AxeBuilder({ page })
      .include(".music-dock")
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    expect(axeResults.violations).toEqual([]);

    await page.getByRole("button", { name: /Playlist \/ Add/i }).click();
    await expect(page.getByRole("button", { name: "Previous Track" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Next Track" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Spotify Jam", exact: true })).toBeVisible();
    if (!isMobile) {
      await expect(volume).toBeVisible();
    }

    await page.getByRole("button", { name: "Collapse" }).click();
    await expect(volume).toBeHidden();
  });

  test("short landscape screens keep every nav item clear of the dock", async ({ app }) => {
    const page = await openHostView(app);
    await page.setViewportSize({ width: 844, height: 390 });
    const dock = await boxOf(page.locator(".music-dock__bar"));
    // The entries do not all fit: the list scrolls, and ends above the player.
    expect(intersects(dock, await boxOf(page.locator(".party-nav-list")))).toBe(false);
    for (const navButton of await page.locator(".party-nav-btn").all()) {
      await navButton.scrollIntoViewIfNeeded();
      await expect(navButton).toBeInViewport({ ratio: 0.95 });
      expect(intersects(dock, await boxOf(navButton))).toBe(false);
    }
  });
});

test.describe("TV stage layout", () => {
  test("groups presentation and narrator buttons and balances the slideshow and countdown grid", async ({
    app,
    isMobile,
  }) => {
    const code = await app.party.openRoom([]);
    await app.party.call(app.party.host, "POST", `/api/rooms/${code}/danmu`, {
      text: "Cheers!",
      locale: "en",
    });

    for (const colorScheme of ["light", "dark"] as const) {
      const page = await app.openAs(app.party.host, { colorScheme });
      await expect(page.getByText("Cheers!")).toBeVisible();
      await expectNoHorizontalOverflow(page);

      const lobbyAxe = await new AxeBuilder({ page })
        .include("[aria-labelledby='lobby-danmu-heading']")
        .withTags(["wcag2a", "wcag2aa"])
        .analyze();
      expect(lobbyAxe.violations).toEqual([]);

      await openModule(page, "TV Stage");
      await expectNoHorizontalOverflow(page);

      const presentBtn = page.getByRole("button", { name: "Presentation mode" });
      const narratorBtn = page.getByRole("button", { name: /Turn narrator on|Narrator on/ });
      const presentBox = await boxOf(presentBtn);
      const narratorBox = await boxOf(narratorBtn);
      // Both action buttons sit in one cluster (same row or tightly stacked on narrow screens).
      if (Math.abs(presentBox.y - narratorBox.y) < 12) {
        const horizontalGap = Math.max(
          0,
          narratorBox.x - (presentBox.x + presentBox.width),
          presentBox.x - (narratorBox.x + narratorBox.width)
        );
        expect(horizontalGap).toBeLessThanOrEqual(32);
      }

      if (!isMobile) {
        await page.setViewportSize({ width: 1440, height: 900 });
        const cards = page.locator(".tv-stage-grid > .tv-stage-card");
        await expect(cards).toHaveCount(2);
        const slideshowCard = await boxOf(cards.nth(0));
        const countdownCard = await boxOf(cards.nth(1));
        expect(Math.abs(slideshowCard.width - countdownCard.width)).toBeLessThanOrEqual(4);
        expect(Math.abs(slideshowCard.y - countdownCard.y)).toBeLessThanOrEqual(2);

        const headingBox = await boxOf(
          page.getByRole("heading", { name: "Live Polaroid Showcase" })
        );
        expect(headingBox.y - slideshowCard.y).toBeLessThanOrEqual(48);
      }

      const tvAxe = await new AxeBuilder({ page })
        .include(".tv-stage")
        .withTags(["wcag2a", "wcag2aa"])
        .analyze();
      expect(tvAxe.violations).toEqual([]);
    }
  });
});
