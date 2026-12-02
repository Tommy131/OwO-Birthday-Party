import { createRoom, expect, makePng, openModule, test, type App } from "./support/fixtures.js";

async function post(app: App, user: Parameters<App["party"]["call"]>[0], code: string, caption: string) {
  const res = await app.party.call(user, "POST", `/api/rooms/${code}/photos`, {
    imageBase64: `data:image/png;base64,${makePng(320, 240).toString("base64")}`,
    captionText: caption,
    wishOriginal: "Happy birthday!",
    naturalWidth: 320,
    naturalHeight: 240,
  });
  expect(res.statusCode).toBe(201);
}

test.describe("Photo wall views", () => {
  test("a phone gets a newest-first list, the wall stays one tap away", async ({ app, isMobile }) => {
    const code = await app.party.openRoom([]);
    await post(app, app.party.host, code, "First");
    await post(app, app.party.host, code, "Second");
    const page = await app.openAs(app.party.host);
    await openModule(page, "Polaroid Wall");

    const feed = page.locator(".polaroid-feed");
    const wall = page.locator(".polaroid-board");
    if (isMobile) {
      await expect(feed).toBeVisible();
      await expect(feed.locator(".polaroid-caption").first()).toHaveText("Second");
      await expect(wall).toHaveCount(0);
      await page.getByRole("button", { name: "Free wall" }).click();
      await expect(wall).toBeVisible();
    } else {
      await expect(wall).toBeVisible();
      await page.getByRole("button", { name: "List", exact: true }).click();
      await expect(feed).toBeVisible();
    }
  });

  test("a new photo from somebody else is announced and shown on request", async ({ app }) => {
    const host = await app.openAs(app.party.host);
    const code = await createRoom(host);
    await openModule(host, "Polaroid Wall");
    const guest = app.party.guests[0]!;
    const guestPage = await app.openAs(guest);
    await expect(guestPage.getByText(code, { exact: true })).toBeVisible();

    await post(app, guest, code, "Surprise");
    const arrival = host.locator(".polaroid-arrival");
    await expect(arrival).toContainText("A new Polaroid just arrived");
    await arrival.getByRole("button", { name: "Show me" }).click();
    await expect(host.locator(".polaroid-arrival")).toHaveCount(0);
    await expect(host.locator(".polaroid-item--new")).toHaveCount(1);
  });

  test("rearranging the wall for everybody asks first", async ({ app, isMobile }) => {
    test.skip(isMobile, "the wall tools are collapsed on phones; same code path");
    const code = await app.party.openRoom([]);
    await post(app, app.party.host, code, "One");
    const page = await app.openAs(app.party.host);
    await openModule(page, "Polaroid Wall");
    await page.getByRole("button", { name: "Scatter" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Rearrange the wall for everyone?");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("zooming keeps the point under the cursor in place", async ({ app, isMobile }) => {
    test.skip(isMobile, "mouse wheel only");
    const code = await app.party.openRoom([]);
    await post(app, app.party.host, code, "Anchor");
    const page = await app.openAs(app.party.host);
    await openModule(page, "Polaroid Wall");
    const card = page.locator(".polaroid-item").first();
    const before = (await card.boundingBox())!;
    const point = { x: before.x + before.width / 2, y: before.y + before.height / 2 };
    await page.mouse.move(point.x, point.y);
    await page.mouse.wheel(0, -300);
    await expect.poll(async () => (await card.boundingBox())!.width).toBeGreaterThan(before.width);
    const after = (await card.boundingBox())!;
    expect(Math.abs(after.x + after.width / 2 - point.x)).toBeLessThan(6);
    expect(Math.abs(after.y + after.height / 2 - point.y)).toBeLessThan(6);
  });

  test("a dialog keeps the keyboard inside until it is closed", async ({ app, isMobile }) => {
    test.skip(isMobile, "keyboard only");
    const code = await app.party.openRoom([]);
    await post(app, app.party.host, code, "One");
    const page = await app.openAs(app.party.host);
    await openModule(page, "Polaroid Wall");
    await page.getByRole("button", { name: "Scatter" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    for (let press = 0; press < 6; press += 1) {
      await page.keyboard.press("Tab");
      expect(await page.evaluate(() => Boolean(document.activeElement?.closest("[role=dialog]")))).toBe(true);
    }
    await page.keyboard.press("Shift+Tab");
    expect(await page.evaluate(() => Boolean(document.activeElement?.closest("[role=dialog]")))).toBe(true);
  });

  test("touch controls on a phone are at least 48px", async ({ app, isMobile }) => {
    test.skip(!isMobile, "phone only");
    const code = await app.party.openRoom([]);
    await post(app, app.party.host, code, "One");
    const page = await app.openAs(app.party.host);
    await openModule(page, "Polaroid Wall");
    const small = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>(".polaroid-toolbar .party-btn, .polaroid-toolbar .party-chip")]
        .filter((el) => el.offsetParent !== null)
        .map((el) => [el.textContent, Math.round(el.getBoundingClientRect().height)] as const)
        .filter(([, height]) => height < 48)
    );
    expect(small).toEqual([]);
  });
});

test("the free wall shows its edge and says when a card has reached it", async ({ app, isMobile }) => {
  test.skip(isMobile, "mouse drag");
  const code = await app.party.openRoom([]);
  await post(app, app.party.host, code, "One");
  const page = await app.openAs(app.party.host);
  await openModule(page, "Polaroid Wall");
  await expect(page.locator(".polaroid-bounds")).toBeVisible();

  const card = (await page.locator(".polaroid-item").first().boundingBox())!;
  await page.mouse.move(card.x + card.width / 2, card.y + 12);
  await page.mouse.down();
  await page.mouse.move(2, 2, { steps: 6 });
  await expect(page.getByText("Edge of the wall")).toBeVisible();
  await page.mouse.up();
  await expect(page.getByText("Edge of the wall")).toHaveCount(0);
});
