import { createRoom, expect, openModule, test } from "./support/fixtures.js";

test.describe("Navigation and alerts", () => {
  test("every page has an address that survives reload and the back button", async ({ app }) => {
    const host = await app.openAs(app.party.host);
    await createRoom(host);

    await openModule(host, "Polaroid Wall");
    await expect(host).toHaveURL(`${app.baseUrl}/photos`);
    await host.reload();
    await expect(host.getByRole("heading", { name: /Polaroid/i }).first()).toBeVisible();
    await expect(host).toHaveURL(`${app.baseUrl}/photos`);

    await openModule(host, "Party Games");
    await expect(host).toHaveURL(`${app.baseUrl}/games`);
    await host.goBack();
    await expect(host).toHaveURL(`${app.baseUrl}/photos`);
    await expect(host.locator(".polaroid-wall-stage")).toBeVisible();
    await host.goForward();
    await expect(host.getByRole("heading", { name: "Party Games", level: 1 })).toBeVisible();
    expect(app.errors).toEqual([]);
  });

  test("a waiting room is announced on every page and joined with one tap", async ({ app }) => {
    const host = await app.openAs(app.party.host);
    await createRoom(host);
    await openModule(host, "Party Games");
    const guest = await app.openAs(app.party.guests[0]!);
    await openModule(guest, "Polaroid Wall");

    await host
      .locator('[data-game="undercover"]')
      .getByRole("button", { name: "Open waiting room" })
      .click();

    const alert = guest.locator(".app-alert");
    await expect(alert).toContainText("The waiting room for Who Is the Undercover?");
    await alert.getByRole("button", { name: "Join" }).click();
    await expect(guest).toHaveURL(`${app.baseUrl}/games`);
    await expect(guest.locator(".app-alert")).toHaveCount(0);
    expect(app.errors).toEqual([]);
  });

  test("the mission board runs next to a board game", async ({ app }) => {
    const host = await app.openAs(app.party.host);
    await createRoom(host);
    await openModule(host, "Party Games");

    await host
      .locator('[data-game="undercover"]')
      .getByRole("button", { name: "Open waiting room" })
      .click();
    await host.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
    await host.getByRole("button", { name: "Open the mission board too" }).click();
    await host.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();

    await expect(host.locator('[data-slot="main"]')).toBeVisible();
    await expect(host.locator('[data-slot="side"]')).toBeVisible();
    await expect(host.getByRole("button", { name: "Open the mission board too" })).toHaveCount(0);
    expect(app.errors).toEqual([]);
  });
});

test("the side navigation keeps its height and place while the page scrolls", async ({ app, isMobile }) => {
  test.skip(isMobile, "phones use the bottom bar");
  const host = await app.openAs(app.party.host, { viewport: { width: 1280, height: 720 } });
  await openModule(host, "Invitations");
  const nav = host.locator("nav.party-sidebar");
  const before = (await nav.boundingBox())!;
  expect(Math.round(before.height)).toBe(720);

  await host.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  expect(await host.evaluate(() => window.scrollY)).toBeGreaterThan(200);
  const after = (await nav.boundingBox())!;
  expect(Math.abs(after.y)).toBeLessThan(1);
  expect(Math.round(after.height)).toBe(720);
  await expect(nav.getByRole("button", { name: "Invitations" })).toBeInViewport();
});

test.describe("Phone chrome", () => {
  test("the bottom bar keeps four pages and a More sheet, and the top bar is one row", async ({
    app,
    isMobile,
  }) => {
    test.skip(!isMobile, "phone layout only");
    const host = await app.openAs(app.party.host);
    const nav = host.locator("nav.party-sidebar");

    // One slim row; language, theme and account sit behind the menu button.
    const topbar = (await host.locator("header.party-topbar").boundingBox())!;
    expect(topbar.height).toBeLessThan(72);
    await expect(host.locator("#global-locale-select")).toBeHidden();
    const menu = host.getByRole("button", { name: "Language, theme & account" });
    await menu.click();
    await expect(host.locator("#global-locale-select")).toBeVisible();
    await expect(host.getByRole("button", { name: "Sign out" })).toBeVisible();
    await host.keyboard.press("Escape");
    await expect(host.locator("#global-locale-select")).toBeHidden();
    await expect(menu).toBeFocused();

    // Four pages plus More: nothing scrolls sideways out of sight.
    await expect(nav.locator(".party-nav-list > li")).toHaveCount(5);
    const more = nav.getByRole("button", { name: "More", exact: true });
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await more.click();
    await expect(more).toHaveAttribute("aria-expanded", "true");
    const sheet = host.getByRole("list", { name: "More pages" });
    await expect(sheet.getByRole("button", { name: "Platform Settings" })).toBeVisible();
    await sheet.getByRole("button", { name: "Feedback" }).click();
    await expect(host).toHaveURL(/feedback/);
    await expect(sheet).toBeHidden();
    await expect(more).toHaveAttribute("aria-current", "page");
  });
});

test("the top bar follows the window width: full controls when wide, one menu when narrow", async ({
  app,
  isMobile,
}) => {
  test.skip(isMobile, "resizes the window itself");
  const host = await app.openAs(app.party.host, { viewport: { width: 1400, height: 800 } });
  const menu = host.getByRole("button", { name: "Language, theme & account" });
  const locale = host.locator("#global-locale-select");
  const topbar = host.locator("header.party-topbar");

  // Wide: the controls sit in the bar on one row, and there is no menu button.
  await expect(topbar).toBeVisible({ timeout: 15_000 });
  await expect(locale).toBeVisible({ timeout: 15_000 });
  await expect(menu).toBeHidden();
  expect((await topbar.boundingBox())!.height).toBeLessThan(80);

  // Narrower: the controls fold into the menu, still on one row.
  for (const width of [1000, 700]) {
    await host.setViewportSize({ width, height: 800 });
    await expect(menu).toBeVisible();
    await expect(locale).toBeHidden();
    expect((await topbar.boundingBox())!.height).toBeLessThan(80);
  }
  await menu.click();
  await expect(locale).toBeVisible();

  // Wide again: back to the full bar, the menu button disappears.
  await host.setViewportSize({ width: 1400, height: 800 });
  await expect(menu).toBeHidden();
  await expect(locale).toBeVisible();
});
