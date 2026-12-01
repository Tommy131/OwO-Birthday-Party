import { createRoom, expect, makePng, openModule, test } from "./support/fixtures.js";

test.describe("Party room and photo wall", () => {
  test("guests land in the room, keep it across reloads and share a phone photo", async ({
    app,
  }) => {
    const host = await app.openAs(app.party.host);
    const code = await createRoom(host);

    // The only open room is entered automatically.
    const guest = await app.openAs(app.party.guests[0]!);
    await expect(guest.getByText(code, { exact: true })).toBeVisible();
    await expect(host.getByText("Friend 1")).toBeVisible();

    await openModule(host, "Polaroid Wall");
    // Reported bug: after a reload the room was forgotten and uploads silently vanished.
    await guest.reload();
    await openModule(guest, "Polaroid Wall");
    await guest.getByRole("button", { name: "Snap & Post Polaroid" }).click();
    await guest.locator("#polaroid-file").setInputFiles({
      name: "IMG_4032.png",
      mimeType: "image/png",
      buffer: makePng(4032, 3024),
    });
    await expect(guest.getByAltText("Preview of the chosen photo")).toBeVisible();
    await guest.getByLabel("Photo Caption").fill("Cake time");
    await guest.getByLabel("Birthday Wish on Back of Card").fill("Alles Gute!");
    const upload = guest.waitForResponse(
      (r) => r.url().endsWith("/photos") && r.request().method() === "POST"
    );
    await guest.getByRole("button", { name: "Post to the wall" }).click();
    expect((await upload).status()).toBe(201);

    await expect(guest.locator(".polaroid-item")).toHaveCount(1);
    await expect(host.locator(".polaroid-item")).toHaveCount(1);
    const size = await host
      .locator(".polaroid-photo-img")
      .evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]);
    expect(size).toEqual([2048, 1536]);

    await guest.reload();
    await openModule(guest, "Polaroid Wall");
    await expect(guest.locator(".polaroid-item")).toHaveCount(1);

    await guest.getByRole("button", { name: "Flip to Wish" }).click();
    await expect(guest.locator(".polaroid-wish-text")).toHaveText("Alles Gute!");
    await guest.getByRole("button", { name: "Back to Photo" }).click();
    await guest.getByRole("button", { name: "Delete photo" }).click();
    await guest.locator(".party-modal").getByRole("button", { name: "Delete photo" }).click();
    await expect(host.locator(".polaroid-item")).toHaveCount(0);
    expect(app.errors).toEqual([]);
  });

  test("a failed upload says why and keeps the form", async ({ app }) => {
    const host = await app.openAs(app.party.host);
    await createRoom(host);
    await openModule(host, "Polaroid Wall");
    await host.getByRole("button", { name: "Snap & Post Polaroid" }).click();

    await host.locator("#polaroid-file").setInputFiles({
      name: "broken.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from("not a picture"),
    });
    await expect(host.getByRole("alert")).toContainText("cannot be read");

    await host.locator("#polaroid-file").setInputFiles({
      name: "ok.png",
      mimeType: "image/png",
      buffer: makePng(300, 200),
    });
    await host.getByLabel("Photo Caption").fill("Keep me");
    await host.getByLabel("Birthday Wish on Back of Card").fill("Prost");
    await host.route("**/photos", (route) =>
      route.request().method() === "POST"
        ? route.fulfill({ status: 413, contentType: "text/html", body: "<h1>413</h1>" })
        : route.continue()
    );
    await host.getByRole("button", { name: "Post to the wall" }).click();
    await expect(host.getByRole("alert")).toContainText("too large");
    await expect(host.getByLabel("Photo Caption")).toHaveValue("Keep me");
  });

  test("a room link joins directly and the production app offers no demo", async ({ app }) => {
    const first = await app.party.openRoom([], "First");
    await app.party.openRoom([], "Second");
    const guest = await app.openAs(app.party.guests[1]!, { path: `/join/${first}` });
    await expect(guest.getByText(first, { exact: true })).toBeVisible();

    // With several open rooms and no link, the guest chooses.
    const chooser = await app.openAs(app.party.guests[2]!);
    await expect(chooser.getByRole("heading", { name: "Open party rooms" })).toBeVisible();
    await openModule(chooser, "Party Games");
    await expect(chooser.getByRole("heading", { name: "Join the party room first" })).toBeVisible();

    const visitor = await app.openAs(null, { path: "/?demo=1" });
    await expect(visitor.getByRole("main").getByRole("button", { name: /Sign in/ })).toBeVisible();
    await expect(visitor.getByRole("button", { name: /demo/i })).toHaveCount(0);
    await expect(visitor.locator(".demo-bar")).toHaveCount(0);
    await expect(visitor.locator(".polaroid-item")).toHaveCount(0);
  });
});
