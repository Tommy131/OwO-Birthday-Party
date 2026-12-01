import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import {
  expect,
  expectNoHorizontalOverflow,
  makePng,
  openModule,
  test,
} from "./support/fixtures.js";

async function expectAccessible(page: Page, label: string): Promise<void> {
  // Let entry transitions finish so contrast is measured on settled colours.
  await page.waitForTimeout(600);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const serious = results.violations
    .filter((v) => v.impact === "critical" || v.impact === "serious")
    .map((v) => `${label}: ${v.id} → ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
  expect(serious).toEqual([]);
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`main screens are accessible and never overflow (${colorScheme})`, async ({ app }) => {
    test.setTimeout(120_000);
    const code = await app.party.openRoom(app.party.guests.slice(0, 4));
    await app.party.call(app.party.host, "POST", `/api/rooms/${code}/photos`, {
      imageBase64: `data:image/png;base64,${makePng(320, 240).toString("base64")}`,
      captionText: "Cake",
      wishOriginal: "Happy birthday!",
      naturalWidth: 320,
      naturalHeight: 240,
    });
    const host = await app.openAs(app.party.host, { colorScheme });
    await expect(host.getByText(code, { exact: true })).toBeVisible();

    const check = async (label: string) => {
      await expectAccessible(host, label);
      for (const width of [320, 390, 1440]) {
        await host.setViewportSize({ width, height: 800 });
        await expectNoHorizontalOverflow(host);
      }
    };

    await check("lobby");
    await openModule(host, "Polaroid Wall");
    await host.getByRole("button", { name: "Snap & Post Polaroid" }).click();
    await check("photo wall");
    await openModule(host, "Party Games");
    await check("game selection");
    await host
      .locator('[data-game="undercover"]')
      .getByRole("button", { name: "Open waiting room" })
      .click();
    await check("tutorial");
    await host.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
    await check("waiting room");

    const game = `/api/rooms/${code}/game`;
    for (const guest of app.party.guests.slice(0, 4)) {
      await app.party.call(guest, "POST", `${game}/seat`);
    }
    await app.party.call(app.party.host, "POST", `${game}/start`);
    const player = await app.openAs(app.party.guests[0]!, { colorScheme });
    await openModule(player, "Party Games");
    await expect(player.locator(".game-turn-card, .game-table")).toBeVisible();
    await expectAccessible(player, "undercover player");
    await expectNoHorizontalOverflow(player);

    await openModule(host, "TV Stage");
    await check("tv stage");
    expect(app.errors).toEqual([]);
  });
}
