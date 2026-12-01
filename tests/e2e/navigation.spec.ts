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
  expect(Math.round(after.y)).toBe(0);
  expect(Math.round(after.height)).toBe(720);
  await expect(nav.getByRole("button", { name: "Invitations" })).toBeInViewport();
});
