import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import {
  createRoom,
  expect,
  expectNoHorizontalOverflow,
  makePng,
  openModule,
  test,
  type App,
} from "./support/fixtures.js";

/** The host opens and starts the mission board through the API; players then use the real UI. */
async function startBoard(app: App): Promise<{ code: string; pages: Page[] }> {
  const host = await app.openAs(app.party.host);
  const code = await createRoom(host);
  const url = (suffix: string) => `/api/rooms/${code}/game${suffix}`;
  const players = app.party.guests.slice(0, 2);
  const pages: Page[] = [];
  for (const user of players) {
    const page = await app.openAs(user);
    await expect(page.getByText("Live Sync Connected")).toBeVisible();
    pages.push(page);
  }
  expect((await app.party.call(app.party.host, "POST", url("/lobby"), { kind: "missions" })).statusCode).toBe(201);
  for (const user of players) {
    expect((await app.party.call(user, "POST", url("/seat?slot=side"))).statusCode).toBe(200);
  }
  expect((await app.party.call(app.party.host, "POST", url("/start?slot=side"))).statusCode).toBe(200);
  for (const page of pages) {
    await openModule(page, "Party Games");
    await expect(page.locator(".mission-goal-card").first()).toBeVisible();
  }
  return { code, pages };
}

const card = (page: Page, title: string) =>
  page.locator(".mission-goal-card").filter({ has: page.getByRole("heading", { name: title }) });

test.describe("Icebreaker goals", () => {
  test("words are checked by the server and form one sentence", async ({ app }) => {
    const { pages } = await startBoard(app);
    const [first, second] = pages as [Page, Page];
    const goal = "One Word From Everyone";

    await card(first, goal).getByLabel("Your English word (one word)").fill("two words");
    await card(first, goal).getByRole("button", { name: "Send" }).click();
    await expect(card(first, goal).getByText(/Still missing|players done/)).toBeVisible();
    await expect(card(first, goal).getByLabel("Your English word (one word)")).toBeVisible();

    await card(first, goal).getByLabel("Your English word (one word)").fill("Happy");
    await card(first, goal).getByRole("button", { name: "Send" }).click();
    await expect(card(first, goal).getByLabel("The birthday sentence so far")).toHaveText("Happy");

    await card(second, goal).getByLabel("Your English word (one word)").fill("birthday");
    await card(second, goal).getByRole("button", { name: "Send" }).click();
    await expect(card(second, goal).getByText("Goal complete!")).toBeVisible();
    await expect(card(first, goal).getByLabel("The birthday sentence so far")).toHaveText(
      "Happy birthday"
    );
    expect(app.errors.filter((e) => !e.includes("status of 400"))).toEqual([]);
  });

  test("a goal has no button that marks it done", async ({ app }) => {
    const { pages } = await startBoard(app);
    const page = pages[0]!;
    for (const title of ["Everyone in the Photo", "Three-Person Team Photo"]) {
      await expect(card(page, title).getByRole("button")).toHaveCount(0);
    }
  });

  test("the countdown starts when all are ready and completes by itself", async ({ app }) => {
    const { pages } = await startBoard(app);
    const goal = "Whole-Room Countdown";
    await card(pages[0]!, goal).getByRole("button", { name: "I am ready" }).click();
    await expect(card(pages[0]!, goal).getByText(/Still missing/)).toBeVisible();
    await card(pages[1]!, goal).getByRole("button", { name: "I am ready" }).click();
    await expect(card(pages[0]!, goal).getByText(/Countdown running/)).toBeAttached();
    await expect(card(pages[0]!, goal).getByText("Goal complete!")).toBeVisible({ timeout: 15_000 });
  });

  test("tagged photos cover players and the board stays accessible", async ({ app }, testInfo) => {
    const { code, pages } = await startBoard(app);
    const [a, b] = app.party.guests as [(typeof app.party.guests)[number], (typeof app.party.guests)[number]];
    const res = await app.party.call(a, "POST", `/api/rooms/${code}/photos`, {
      imageBase64: `data:image/png;base64,${makePng(60, 40).toString("base64")}`,
      captionText: "Cake",
      wishOriginal: "Cheers",
      naturalWidth: 60,
      naturalHeight: 40,
      participantUserIds: [b.userId],
    });
    expect(res.statusCode).toBe(201);

    const page = pages[0]!;
    const goal = "Everyone in the Photo";
    await expect(card(page, goal).getByText("Goal complete!")).toBeVisible();
    await expectNoHorizontalOverflow(page);

    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      // Colours fade when the theme flips; scan the settled page, not a frame in between.
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      );
      await page.waitForFunction(() =>
        document.getAnimations().every((a) => a.playState !== "running")
      );
      const results = await new AxeBuilder({ page })
        .include(".mission-goal-card")
        .withTags(["wcag2a", "wcag2aa"])
        .analyze();
      expect(results.violations).toEqual([]);
      await card(page, goal).screenshot({
        path: testInfo.outputPath(`mission-goal-${colorScheme}.png`),
      });
    }
  });
});
