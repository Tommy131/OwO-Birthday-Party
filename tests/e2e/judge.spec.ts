import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./support/fixtures.js";

type Box = { left: number; top: number; right: number; bottom: number };

async function box(page: Page, selector: string): Promise<Box> {
  return page.locator(selector).first().evaluate((element) => {
    const r = element.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  });
}

const overlaps = (a: Box, b: Box) =>
  a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;

for (const [width, height] of [
  [1280, 720],
  [1920, 1080],
] as const) {
  test(`the AI judge hosts werewolf on a ${height}p television`, async ({ app, isMobile }, testInfo) => {
    test.skip(Boolean(isMobile), "the television is a large screen");
    test.setTimeout(90_000);
    const { party } = app;
    const code = await party.openRoom();
    const tvUser = party.addUser("Living room TV");
    await party.call(party.host, "PUT", "/api/screen/account", { userId: tvUser.userId });

    const tv = await app.openAs(tvUser, { viewport: { width, height }, colorScheme: "dark" });
    await expect(tv.getByTestId("tv-presentation")).toBeVisible();
    await expect(tv.getByTestId("tv-judge")).toHaveCount(0);

    const game = `/api/rooms/${code}/game`;
    await party.call(party.host, "POST", `${game}/lobby`, { kind: "werewolf" });
    for (const user of [party.host, ...party.guests]) await party.call(user, "POST", `${game}/seat`);
    await party.call(party.host, "POST", `${game}/start`);

    const judge = tv.getByTestId("tv-judge");
    await expect(judge).toBeVisible();
    await expect(judge).toHaveClass(/tv-judge--night/);
    await expect(judge).toContainText("AI judge");
    await tv.getByRole("button", { name: "Start the show" }).click();
    await tv.waitForTimeout(1200);
    await tv.screenshot({ path: testInfo.outputPath(`judge-${height}p.png`) });

    // Inside the window, beside the announcement rather than over it, and the page holds still.
    const face = await box(tv, ".tv-judge");
    expect(face.left).toBeGreaterThanOrEqual(0);
    expect(face.top).toBeGreaterThanOrEqual(0);
    expect(face.bottom).toBeLessThanOrEqual(height);
    expect(overlaps(face, await box(tv, ".tv-presentation__game .game-stage-hero"))).toBe(false);
    expect(await tv.evaluate(() => document.scrollingElement!.scrollHeight)).toBeLessThanOrEqual(height);

    // The join code is never cut off to make room for the judge.
    const codes = await box(tv, ".screen-codes");
    expect(codes.bottom).toBeLessThanOrEqual(height + 1);
    expect(codes.right).toBeLessThanOrEqual(width + 1);

    const results = await new AxeBuilder({ page: tv }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(
      results.violations
        .filter((v) => v.impact === "critical" || v.impact === "serious")
        .map((v) => `${v.id} → ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)
    ).toEqual([]);
  });
}
