import AxeBuilder from "@axe-core/playwright";
import { expect, makePng, test } from "./support/fixtures.js";

/** A landscape picture like the router's printout: name, password and a QR code on white. */
const WIFI_PNG = makePng(1492, 994);

test("the host replaces the guest Wi-Fi picture and the screen shows it", async ({
  app,
  isMobile,
}, testInfo) => {
  test.setTimeout(90_000);
  const { party } = app;

  const host = await app.openAs(party.host, { path: "/settings?tab=wifi" });
  const panel = host.getByRole("tabpanel", { name: "Guest Wi-Fi" });
  await expect(panel.getByText("No picture yet")).toBeVisible();

  await panel.locator('input[type="file"]').setInputFiles({
    name: "wifi.png",
    mimeType: "image/png",
    buffer: WIFI_PNG,
  });
  await panel.getByRole("button", { name: "Replace picture" }).click();
  await expect(panel.getByRole("status")).toHaveText("The big screen now shows the new picture.");
  const first = (await party.call(party.host, "GET", "/api/guest-wifi")).json().data.imageUrl;
  expect(first).not.toBeNull();

  // A second picture asks first, because the old one is deleted for good.
  await panel.locator('input[type="file"]').setInputFiles({
    name: "wifi-2.png",
    mimeType: "image/png",
    buffer: makePng(1200, 800),
  });
  await panel.getByRole("button", { name: "Replace picture" }).click();
  await host.getByRole("dialog").getByRole("button", { name: "Replace picture" }).click();
  await expect(panel.getByRole("status")).toBeVisible();
  expect((await party.call(party.host, "GET", first)).statusCode).toBe(404);

  // The preview stays inside its card on every width.
  const preview = (await panel.locator(".guest-wifi__preview img").boundingBox())!;
  const card = (await panel.locator(".party-card").boundingBox())!;
  expect(preview.x + preview.width).toBeLessThanOrEqual(card.x + card.width + 1);
  const results = await new AxeBuilder({ page: host }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual(
    []
  );
  await host.screenshot({ path: testInfo.outputPath("settings-wifi.png"), fullPage: true });

  test.skip(Boolean(isMobile), "the television is a large screen");
  await party.openRoom([]);
  const tvUser = party.addUser("Living room TV");
  await party.call(party.host, "PUT", "/api/screen/account", { userId: tvUser.userId });
  for (const viewport of [
    { width: 1920, height: 1080 },
    { width: 1280, height: 720 },
  ]) {
    const tv = await app.openAs(tvUser, { viewport, colorScheme: "dark" });
    // Without photos the Wi-Fi picture has the photo place to itself, whole and on screen.
    const image = tv.getByRole("img", { name: "Guest Wi-Fi name, password and QR code" });
    await expect(image).toBeVisible();
    const box = (await image.boundingBox())!;
    const place = (await tv.locator(".tv-presentation__photo").boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
    expect(box.x + box.width).toBeLessThanOrEqual(place.x + place.width + 1);
    expect(box.height).toBeGreaterThan(viewport.height * 0.45);
    await tv.screenshot({ path: testInfo.outputPath(`screen-wifi-${viewport.height}.png`) });
  }
});
