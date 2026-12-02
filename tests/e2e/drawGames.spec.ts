import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, expectNoHorizontalOverflow, test, type App } from "./support/fixtures.js";

/** Opens a Draw & Guess match with three guests through the API. */
async function startDrawGuess(app: App) {
  const players = app.party.guests.slice(0, 3);
  const code = await app.party.openRoom(players);
  const url = `/api/rooms/${code}/game`;
  await app.party.call(app.party.host, "POST", `${url}/lobby`, { kind: "draw_guess" });
  for (const user of players) await app.party.call(user, "POST", `${url}/seat`);
  await app.party.call(app.party.host, "POST", `${url}/start`);
  const view = async (user = players[0]!) =>
    (await app.party.call(user, "GET", url)).json().data.game;
  return { players, url, view, code };
}

async function scribble(page: Page, offset: number): Promise<void> {
  const canvas = page.locator(".drawing-canvas--editable");
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * offset);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * offset, { steps: 6 });
  await page.mouse.up();
}

test.describe("Draw & Guess", () => {
  test("a drawing is undone one stroke at a time and the match ends in an award show", async ({
    app,
    isMobile,
  }, testInfo) => {
    const match = await startDrawGuess(app);
    const drawerId = (await match.view()).play.drawerUserId as string;
    const drawer = match.players.find((p) => p.userId === drawerId)!;
    const guessers = match.players.filter((p) => p.userId !== drawerId);

    const drawerPage = await app.openAs(drawer, { path: "/games" });
    await drawerPage.locator(".draw-choices__word").first().click();
    await expect(drawerPage.locator(".drawing-canvas--editable")).toBeVisible();
    for (const offset of [0.15, 0.25, 0.35]) await scribble(drawerPage, offset);
    const strokes = async () => (await match.view(drawer)).play.strokes.length as number;
    await expect.poll(strokes).toBe(3);
    await drawerPage.getByRole("button", { name: "Undo" }).click();
    await expect.poll(strokes).toBe(2);
    await expectNoHorizontalOverflow(drawerPage);
    await drawerPage.screenshot({ path: testInfo.outputPath("drawer.png") });

    const guesserPage = await app.openAs(guessers[0]!, { path: "/games" });
    await expect(guesserPage.locator(".draw-shape")).toBeVisible();
    await guesserPage.screenshot({ path: testInfo.outputPath("guesser.png") });

    // Everybody solves the first word; the remaining turns are skipped by the host.
    const answer = (await match.view(drawer)).play.secretWord.en as string;
    for (const guesser of guessers) {
      const game = await match.view(guesser);
      await app.party.call(guesser, "POST", `${match.url}/actions`, {
        seq: game.seq,
        action: { type: "draw_guess_submit", text: answer },
      });
    }
    for (let i = 0; i < 30; i += 1) {
      const game = await match.view();
      if (game.play.phase === "gallery_vote") break;
      await app.party.call(app.party.host, "POST", `${match.url}/advance`, { seq: game.seq });
    }

    await expect(guesserPage.locator(".draw-vote__card")).toHaveCount(1);
    await guesserPage.screenshot({ path: testInfo.outputPath("vote.png") });
    for (const voter of match.players) {
      const game = await match.view(voter);
      const entry = game.play.gallery?.entries.find((e: { isMine: boolean }) => !e.isMine);
      if (!entry) continue;
      await app.party.call(voter, "POST", `${match.url}/actions`, {
        seq: game.seq,
        action: { type: "gallery_vote", entryId: entry.id },
      });
    }

    const show = guesserPage.getByRole("dialog", { name: "Awards" });
    await expect(show).toBeVisible();
    await show.getByRole("button", { name: "Next" }).click();
    await guesserPage.screenshot({ path: testInfo.outputPath("award.png") });
    const scan = await new AxeBuilder({ page: guesserPage }).include(".awards").analyze();
    expect(scan.violations).toEqual([]);
    await show.getByRole("button", { name: "Skip the show" }).click();
    await expect(show).toBeHidden();
    await expect(guesserPage.getByRole("button", { name: "Replay the awards" })).toBeVisible();
    await guesserPage.screenshot({ path: testInfo.outputPath("summary.png") });
    if (isMobile) await expectNoHorizontalOverflow(guesserPage);
    expect(app.errors).toEqual([]);
  });

  test("the shared screen shows the whole canvas", async ({ app, isMobile }, testInfo) => {
    test.skip(isMobile, "the TV is a large screen");
    const match = await startDrawGuess(app);
    const game = await match.view();
    const drawer = match.players.find((p) => p.userId === game.play.drawerUserId)!;
    await app.party.call(drawer, "POST", `${match.url}/actions`, {
      seq: game.seq,
      action: { type: "draw_guess_choose", index: 0 },
    });
    const tv = await app.openAs(app.party.host, {
      path: "/tv",
      viewport: { width: 1920, height: 1080 },
    });
    await tv.getByRole("button", { name: "Presentation mode" }).click();
    const canvas = tv.locator(".tv-presentation .drawing-canvas");
    await expect(canvas).toBeVisible();
    await tv.screenshot({ path: testInfo.outputPath("tv.png") });
    const box = (await canvas.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(1080);
    // The page behind the presentation must not run a second copy (it would double the sounds).
    await expect(tv.locator(".draw-guess-layout")).toHaveCount(1);
  });
});

test.describe("Draw Chain reveal", () => {
  test("pages turn by themselves and everybody judges the guess quoted under its drawing", async ({
    app,
  }, testInfo) => {
    test.setTimeout(90_000);
    const players = app.party.guests.slice(0, 3);
    const code = await app.party.openRoom(players);
    const url = `/api/rooms/${code}/game`;
    await app.party.call(app.party.host, "POST", `${url}/lobby`, { kind: "draw_chain" });
    for (const user of players) await app.party.call(user, "POST", `${url}/seat`);
    await app.party.call(app.party.host, "POST", `${url}/start`);
    const view = async (user = players[0]!) =>
      (await app.party.call(user, "GET", url)).json().data.game;
    const act = async (user: (typeof players)[number], action: object) => {
      const game = await view(user);
      await app.party.call(user, "POST", `${url}/actions`, { seq: game.seq, action });
    };
    const stroke = {
      id: "s1",
      color: "#C2185B",
      width: 0.02,
      points: [
        { x: 0.2, y: 0.2 },
        { x: 0.8, y: 0.7 },
      ],
    };
    for (const user of players) {
      await act(user, { type: "draw_chain_submit_text", text: `A cake for ${user.name}` });
    }
    for (const user of players) {
      await act(user, { type: "draw_chain_submit_drawing", strokes: [stroke] });
    }
    for (const user of players) {
      await act(user, { type: "draw_chain_submit_text", text: "Looks like a rocket" });
    }

    // Seats are shuffled: the first book's guess is written by whoever sits second.
    const order = (await view()).play.players.map((p: { userId: string }) => p.userId);
    const byId = (id: string) => players.find((p) => p.userId === id)!;
    const [me, author, other] = [byId(order[0]), byId(order[1]), byId(order[2])];

    const page = await app.openAs(me, { path: "/games" });
    await expect(page.locator(".chain-msg__bubble").first()).toBeVisible();
    // No tap needed: the drawing and then the guess arrive on their own.
    const judge = page.getByRole("button", { name: "Got it right" });
    await expect(judge).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(".chain-quote .drawing-canvas")).toBeVisible();
    await expect(page.getByRole("button", { name: /Turn the page|Reveal next/ })).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath("judge.png") });
    const scan = await new AxeBuilder({ page }).include(".chain-story").analyze();
    expect(scan.violations).toEqual([]);

    await judge.click();
    await expect(page.getByText("Voted: 1 / 2")).toBeVisible();
    expect((await view()).play.revealEntryIndex).toBe(2);
    expect((await view(author)).play.judging).toMatchObject({ isMine: true, canVote: false });
    await act(other, { type: "draw_chain_judge", matched: false });
    await expect(page.getByText("Right 1 · Off 1")).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("verdict.png") });
    await expect.poll(async () => (await view()).play.revealBookIndex, { timeout: 15_000 }).toBe(1);

    // The host ends the story early; after the vote the match can be kept as pictures.
    const hostAdvance = async () => {
      const game = await view();
      return app.party.call(app.party.host, "POST", `${url}/advance`, { seq: game.seq });
    };
    expect((await hostAdvance()).statusCode).toBe(200);
    expect((await view()).play.phase).toBe("gallery_vote");
    await hostAdvance();
    await page.getByRole("button", { name: "Skip the show" }).click();
    for (const name of [
      "Put the awards on the photo wall",
      "Put the wildest chain on the photo wall",
    ]) {
      await page.getByRole("button", { name }).click();
      await expect(page.getByRole("button", { name })).toBeDisabled();
    }
    const photos = (await app.party.call(me, "GET", `/api/rooms/${code}/photos`)).json().data
      .photos as Array<{ imageUrl: string }>;
    expect(photos).toHaveLength(2);
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save the awards as a picture" }).click();
    await (await download).saveAs(testInfo.outputPath("poster.png"));
    expect(app.errors).toEqual([]);
  });
});
