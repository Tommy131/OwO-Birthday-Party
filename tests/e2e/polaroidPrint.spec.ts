import { expect, makePng, test, type App } from "./support/fixtures.js";

/** A room with a television account and one photo of the given shape. */
async function showPhoto(app: App, width: number, height: number) {
  const { party } = app;
  const code = await party.openRoom(party.guests.slice(0, 2));
  const tv = party.addUser("Living room TV");
  await party.call(tv, "POST", `/api/rooms/${code}/join`);
  await party.call(party.host, "PUT", "/api/screen/account", { userId: tv.userId });
  await party.call(party.host, "POST", `/api/rooms/${code}/photos`, {
    imageBase64: `data:image/png;base64,${makePng(width, height).toString("base64")}`,
    captionText: "A rather long caption about the whole evening that keeps going",
    wishOriginal: "Happy birthday! Alles Gute zum Geburtstag, du bist wunderbar, wir feiern mit dir",
    naturalWidth: width,
    naturalHeight: height,
  });
  return tv;
}

for (const [shape, width, height] of [
  ["upright", 900, 1200],
  ["wide", 1920, 1080],
] as const) {
  test(`the television prints an ${shape} photo with even, narrow paper edges`, async ({
    app,
    isMobile,
  }) => {
    test.skip(isMobile, "the television is a large screen");
    const tv = await showPhoto(app, width, height);
    const page = await app.openAs(tv, { viewport: { width: 1280, height: 720 } });
    const print = page.locator(".tv-print");
    await expect(print).toBeVisible();
    const paper = (await print.boundingBox())!;
    const photo = (await print.locator("img").boundingBox())!;
    const room = (await page.locator(".tv-presentation__photo").boundingBox())!;

    const left = photo.x - paper.x;
    const right = paper.x + paper.width - (photo.x + photo.width);
    const top = photo.y - paper.y;
    expect(Math.abs(left - right)).toBeLessThanOrEqual(1);
    expect(Math.abs(left - top)).toBeLessThanOrEqual(1);
    expect(left).toBeLessThanOrEqual(28);
    // The whole picture, in its own shape, and the paper stays inside its place.
    expect(Math.abs(photo.width / photo.height - width / height)).toBeLessThan(0.02);
    expect(paper.y).toBeGreaterThanOrEqual(room.y - 1);
    expect(paper.y + paper.height).toBeLessThanOrEqual(room.y + room.height + 1);
    expect(paper.x + paper.width).toBeLessThanOrEqual(room.x + room.width + 1);
    // Caption, wish and author are written on the wide bottom edge.
    await expect(print.locator("figcaption")).toContainText("Happy birthday!");
  });
}
