import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { expect, expectNoHorizontalOverflow, test } from "./support/fixtures.js";

async function seriousViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  return results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => v.id);
}

/** Inside the window, not cut off at any edge. */
async function expectInView(page: Page, locator: Locator) {
  const box = await locator.boundingBox();
  const view = page.viewportSize()!;
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(view.width + 0.5);
  expect(box!.y + box!.height).toBeLessThanOrEqual(view.height + 0.5);
}

test("the cake is cut on every phone, one piece for everyone there, and can be watched again", async ({
  app,
}, testInfo) => {
  test.setTimeout(90_000);
  const { party } = app;
  // Three guests belong to the room; only two of them have it open.
  await party.openRoom(party.guests.slice(0, 3));
  const host = await app.openAs(party.host);
  const guest = await app.openAs(party.guests[0]!, { reducedMotion: "no-preference" });
  const night = await app.openAs(party.guests[1]!, {
    reducedMotion: "no-preference",
    colorScheme: "dark",
  });
  for (const page of [host, guest, night]) {
    await expect(page.locator(".party-intro-stage")).toHaveCount(0, { timeout: 15_000 });
  }

  await party.call(party.host, "PUT", "/api/countdown", {
    cakeTimeUtc: new Date(Date.now() + 3000).toISOString(),
  });

  const show = guest.getByRole("dialog", { name: "HAPPY BIRTHDAY! TIME TO CUT THE CAKE!" });
  await expect(show).toBeVisible({ timeout: 12_000 });
  // Host and two guests are online; the third guest is not counted.
  await expect(show).toHaveAttribute("data-pieces", "3");
  await guest.waitForTimeout(1200);
  await guest.screenshot({ path: testInfo.outputPath("cake-arrive.png") });
  await expect(guest.locator(".cake-show--cut")).toBeVisible({ timeout: 6000 });
  await guest.waitForTimeout(900);
  await guest.screenshot({ path: testInfo.outputPath("cake-cut.png") });

  await expect(show.getByRole("status")).toHaveText("3 pieces, one for everyone!", {
    timeout: 12_000,
  });
  await guest.screenshot({ path: testInfo.outputPath("cake-done.png") });
  await expect(night.locator(".cake-show--done")).toBeVisible({ timeout: 6000 });
  await night.screenshot({ path: testInfo.outputPath("cake-done-dark.png") });

  // Everything fits the window: words, cake, chef and both buttons.
  for (const part of [
    show.locator(".cake-show__title"),
    show.locator(".cake-show__scene"),
    show.getByRole("button", { name: "Watch again" }),
    show.getByRole("button", { name: "Back to the party" }),
  ]) {
    await expectInView(guest, part);
  }
  await expectNoHorizontalOverflow(guest);
  expect(await seriousViolations(guest)).toEqual([]);

  // Again from the start, then back to the party.
  await show.getByRole("button", { name: "Watch again" }).click();
  await expect(show.getByRole("status")).toHaveText("");
  await expect(guest.locator(".cake-show--arrive")).toBeVisible();
  await show.getByRole("button", { name: "Back to the party" }).click();
  await expect(show).toHaveCount(0);

  // The lobby keeps a way back to it; Escape closes it like any dialog.
  await guest.getByRole("button", { name: "Watch the cake cutting again" }).click();
  await expect(show).toBeVisible();
  await guest.keyboard.press("Escape");
  await expect(show).toHaveCount(0);

  // With reduced motion the finished cake shows at once.
  const still = host.getByRole("dialog", { name: "HAPPY BIRTHDAY! TIME TO CUT THE CAKE!" });
  await expect(still.getByRole("status")).toHaveText("3 pieces, one for everyone!");
  await host.screenshot({ path: testInfo.outputPath("cake-still.png") });

  expect(app.errors).toEqual([]);
});
