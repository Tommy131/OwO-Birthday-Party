import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, expectNoHorizontalOverflow, test, type App } from "./support/fixtures.js";

/** A room with the host and every guest, with the party open today. */
async function openParty(app: App): Promise<string> {
  const code = await app.party.openRoom();
  const labels = { en: "Party", "zh-CN": "派对", de: "Party", id: "Pesta" };
  await app.party.call(app.party.host, "POST", "/api/invitations", {
    eventTitle: labels,
    eventTimeUtc: new Date().toISOString(),
    location: "Marienplatz 1",
    locationCity: "Munich",
    welcomeMessage: labels,
  });
  return code;
}

async function startMatch(app: App, code: string, kind: "werewolf" | "draw_guess"): Promise<void> {
  const url = `/api/rooms/${code}/game`;
  await app.party.call(app.party.host, "POST", `${url}/lobby`, { kind });
  for (const user of [app.party.host, ...app.party.guests]) {
    await app.party.call(user, "POST", `${url}/seat`);
  }
  await app.party.call(app.party.host, "POST", `${url}/start`);
}

/** Elements whose box sticks out of the box of their closest `container` ancestor. */
async function spilling(page: Page, selector: string, container: string): Promise<number> {
  return page.evaluate(
    ([child, parent]) =>
      [...document.querySelectorAll(child!)].filter((element) => {
        const inner = element.getBoundingClientRect();
        const outer = element.closest(parent!)!.getBoundingClientRect();
        return inner.left < outer.left - 1 || inner.right > outer.right + 1;
      }).length,
    [selector, container]
  );
}

test("the lobby greets everyone with the host's party", async ({ app }) => {
  await openParty(app);
  const page = await app.openAs(app.party.guests[0]!);
  await expect(page.getByText("Welcome to Tommy's Birthday Party!")).toBeVisible();
});

test("settings cards keep their spacing and their choices stay inset", async ({ app }) => {
  const page = await app.openAs(app.party.host, {
    path: "/settings",
    viewport: { width: 320, height: 700 },
  });
  await expect(page.getByRole("tab")).toHaveCount(4);
  expect(await spilling(page, ".party-fieldset", ".party-card")).toBe(0);
  const insets = await page.locator("fieldset").first().evaluate((fieldset) => {
    const box = fieldset.getBoundingClientRect();
    const card = fieldset.closest(".party-card")!.getBoundingClientRect();
    return [box.left - card.left, card.right - box.right];
  });
  expect(Math.min(...insets)).toBeGreaterThanOrEqual(12);

  for (const [tab, count] of [["screen", 2], ["spotify", 2], ["ai", 2]] as const) {
    await page.locator(`#settings-tab-${tab}`).click();
    const cards = page.locator(`#settings-panel-${tab} .party-card`);
    await expect(cards).toHaveCount(count);
    const gap = await cards.evaluateAll(
      ([first, second]) =>
        second!.getBoundingClientRect().top - first!.getBoundingClientRect().bottom
    );
    expect(gap).toBeGreaterThanOrEqual(16);
    expect(await spilling(page, `#settings-panel-${tab} .party-mono`, ".party-card")).toBe(0);
    await expectNoHorizontalOverflow(page);
  }
});

test("settings tabs work by keyboard, keep their address and pass axe", async ({ app }) => {
  const page = await app.openAs(app.party.host, { path: "/settings" });
  await page.getByRole("tab", { name: "Permissions" }).focus();
  await page.keyboard.press("End");
  await expect(page.getByRole("tab", { name: "AI & voice" })).toBeFocused();
  await expect(page.getByRole("heading", { name: "owo-ai-studio connection" })).toBeVisible();
  // No gateway is configured in the tests, and the page says so.
  await expect(page.getByText("Turned off", { exact: true })).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Prepare clips" })).toBeDisabled();
  await page.reload();
  await expect(page.getByRole("tab", { name: "AI & voice" })).toHaveAttribute(
    "aria-selected",
    "true"
  );
  for (const tab of ["permissions", "screen", "spotify", "ai"]) {
    await page.locator(`#settings-tab-${tab}`).click();
    await expect(page.locator(`#settings-panel-${tab} .party-card`).first()).toBeVisible();
    // A button that has just been enabled still fades in; check once it has settled.
    await expect(async () => {
      const results = await new AxeBuilder({ page }).analyze();
      expect(results.violations.map((violation) => violation.id)).toEqual([]);
    }).toPass({ timeout: 5000 });
  }
  expect(app.errors).toEqual([]);
});

test("the signed-out phone page has no bar covering its only action", async ({ app, isMobile }) => {
  test.skip(!isMobile, "phone layout");
  const page = await app.openAs(null);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("nav.party-sidebar")).toHaveCount(0);
});

test("table avatars stay inside their circle and leave the name readable", async ({
  app,
  isMobile,
}) => {
  test.skip(!isMobile, "phone table");
  const code = await openParty(app);
  await startMatch(app, code, "werewolf");
  const page = await app.openAs(app.party.guests[0]!, { path: "/games" });
  await expect(page.locator(".gt-seat img").first()).toBeVisible();
  const covered = await page.locator(".gt-seat").evaluateAll((seats) =>
    seats.filter((seat) => {
      const name = seat.querySelector(".gt-seat__name")!.getBoundingClientRect();
      const picture = seat.querySelector("img")?.getBoundingClientRect();
      return picture !== undefined && picture.bottom > name.top + 1;
    }).length
  );
  expect(covered).toBe(0);
});

test("first-run setup on a phone is not covered by the locked navigation", async ({
  app,
  isMobile,
}) => {
  test.skip(!isMobile, "phone layout");
  // The shared fixture has finished setup already; report it as unfinished to this page only.
  const page = await app.openAs(app.party.host);
  await page.route("**/api/setup/status", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.data.setupCompleted = false;
    await route.fulfill({ response, json: body });
  });
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("form.party-form")).toBeVisible();
  await expect(page.locator("nav.party-sidebar")).toHaveCount(0);
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test("a narrow desktop window keeps the brand on one line", async ({ app, isMobile }) => {
  test.skip(isMobile, "desktop layout");
  const page = await app.openAs(app.party.host, { viewport: { width: 720, height: 450 } });
  const title = page.locator(".party-topbar__brand strong");
  await expect(title).toBeVisible();
  expect(await title.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(0);
  const emblem = (await page.locator(".party-emblem").boundingBox())!;
  expect(emblem.height).toBeLessThan(32);
});

test("phone navigation labels fit their buttons without splitting short words", async ({
  app,
  isMobile,
}) => {
  test.skip(!isMobile, "phone layout");
  const page = await app.openAs(app.party.guests[0]!, { viewport: { width: 390, height: 844 } });
  const labels = page.locator(".party-nav-btn__text");
  await expect(labels.first()).toBeVisible();
  const lines = await labels.evaluateAll((nodes) =>
    nodes
      .filter((node) => !node.textContent!.includes(" "))
      .map((node) => node.getClientRects()[0]!.height / parseFloat(getComputedStyle(node).lineHeight))
  );
  for (const count of lines) expect(count).toBeLessThan(1.5);
});

test("the top bar stays in reach while a long page scrolls", async ({ app }) => {
  const page = await app.openAs(app.party.host, {
    path: "/settings?tab=spotify",
    viewport: { width: 390, height: 500 },
  });
  await expect(page.locator("#settings-panel-spotify .party-card")).toHaveCount(2);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const box = await page.locator(".party-topbar").boundingBox();
  expect(Math.abs(box!.y)).toBeLessThan(1);
});

test("a desktop drawing match shows the sheet on the first screen", async ({ app, isMobile }) => {
  test.skip(isMobile, "desktop layout");
  const code = await openParty(app);
  await startMatch(app, code, "draw_guess");
  // The turn order is random: let the drawer pick a word, then look through both pairs of eyes.
  const url = `/api/rooms/${code}/game`;
  const game = (await app.party.call(app.party.host, "GET", url)).json().data.game;
  const everyone = [app.party.host, ...app.party.guests];
  const drawer = everyone.find((user) => user.userId === game.play.drawerUserId)!;
  await app.party.call(drawer, "POST", `${url}/actions`, {
    seq: game.seq,
    action: { type: "draw_guess_choose", index: 0 },
  });
  const guesser = app.party.guests.find((user) => user !== drawer)!;
  for (const user of [guesser, drawer]) {
    const page = await app.openAs(user, { path: "/games", viewport: { width: 1440, height: 900 } });
    const sheet = page.locator(".drawing-canvas").first();
    await expect(sheet).toBeVisible();
    const box = (await sheet.boundingBox())!;
    expect(box.y + box.height, `${user === drawer ? "drawer" : "guesser"} at ${box.y}+${box.height}`).toBeLessThanOrEqual(900);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    if (user === drawer) {
      const tools = (await page.locator(".drawing-toolbar").boundingBox())!;
      expect(tools.y + tools.height).toBeLessThanOrEqual(900);
    }
  }
});

test("long player badges stay inside their cards", async ({ app, isMobile }) => {
  test.skip(isMobile, "desktop layout");
  const code = await openParty(app);
  await startMatch(app, code, "werewolf");
  const page = await app.openAs(app.party.guests[0]!, {
    path: "/games",
    viewport: { width: 1440, height: 900 },
  });
  await expect(page.locator(".seat-pill").first()).toBeVisible();
  expect(await spilling(page, ".seat-pill .party-badge", ".seat-pill")).toBe(0);
});

test("the expanded player still shows its skip icons", async ({ app, isMobile }) => {
  test.skip(isMobile, "desktop layout");
  const page = await app.openAs(app.party.host);
  await page.getByRole("button", { name: /Playlist \/ Add/i }).click();
  await expect(page.locator(".music-dock__skip svg").first()).toBeVisible();
  await expect(page.locator(".music-dock__skip svg").last()).toBeVisible();
});

for (const kind of ["werewolf", "draw_guess"] as const) {
  test(`the ${kind} phone table passes the axe checks`, async ({ app, isMobile }) => {
    test.skip(!isMobile, "phone table");
    const code = await openParty(app);
    await startMatch(app, code, kind);
    // The drawer's table differs from everybody else's, and the turn order is random.
    const viewers = [app.party.guests[0]!];
    if (kind === "draw_guess") {
      const url = `/api/rooms/${code}/game`;
      const game = (await app.party.call(app.party.host, "GET", url)).json().data.game;
      const everyone = [app.party.host, ...app.party.guests];
      const drawer = everyone.find((user) => user.userId === game.play.drawerUserId)!;
      viewers.splice(0, 1, drawer, app.party.guests.find((user) => user !== drawer)!);
    }
    for (const viewer of viewers) {
      const page = await app.openAs(viewer, { path: "/games" });
      await expect(page.locator(kind === "werewolf" ? ".game-table" : ".dgt-stage")).toBeVisible();
      const results = await new AxeBuilder({ page }).analyze();
      expect(results.violations.map((violation) => violation.id)).toEqual([]);
    }
  });
}
