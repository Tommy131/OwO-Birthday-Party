import { expect, openModule, showMusicDock, test } from "./support/fixtures.js";

test("shared playlist, speaker device, Spotify Jam on the TV and guest restrictions", async ({
  app,
}) => {
  await app.party.openRoom();
  const page = await app.openAs(app.party.host);
  await showMusicDock(page);

  // 2b. Shared party playlist: add by URL, claim this device as the sound output, play
  const audio = page.locator(".music-dock audio");
  await page.getByRole("button", { name: /Playlist \/ Add/i }).click();
  await page.getByPlaceholder(/https:\/\/\.\.\. or \/assets/i).fill("/assets/games/audio/bgm-party-upbeat.mp3");
  await page.getByRole("button", { name: "Add to Playlist" }).click();
  await expect(page.locator(".music-track-row")).toHaveCount(6);

  // Nothing sounds until a device is chosen
  await expect(page.getByText("No device is playing sound").first()).toBeVisible();
  expect(await audio.evaluate((el: HTMLAudioElement) => el.paused)).toBe(true);
  await page.getByRole("button", { name: /^06 bgm-party-upbeat/ }).click();
  await expect(page.getByRole("status").filter({ hasText: "Sound plays on this device" })).toBeVisible();
  await expect(page.locator(".music-dock__title")).toContainText("bgm-party-upbeat");
  await expect.poll(() => audio.evaluate((el: HTMLAudioElement) => el.paused)).toBe(false);

  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect.poll(() => audio.evaluate((el: HTMLAudioElement) => el.paused)).toBe(true);
  await page.getByRole("button", { name: "Stop sound on this device" }).click();
  await expect(page.getByRole("status").filter({ hasText: "No device is playing sound" })).toBeVisible();

  // Guests see the shared player but cannot control it until the host allows it.
  const early = await app.openAs(app.party.guests[0]!);
  await showMusicDock(early);
  await expect(early.getByRole("button", { name: "Play", exact: true })).toBeDisabled();
  await early.close();

  // 2c. Spotify is Jam only: no embedded player, only a host-managed invite link
  await page.getByRole("tab", { name: "Spotify Jam" }).click();
  await expect(page.getByText(/No Spotify Jam yet/i)).toBeVisible();
  await expect(page.locator("iframe[src*='spotify']")).toHaveCount(0);
  const jamInput = page.getByPlaceholder(/spotify\.link/i);
  await jamInput.fill("https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M");
  await page.getByRole("button", { name: "Share Jam" }).click();
  await expect(page.getByRole("alert")).toContainText(/Jam invite link/i);
  await jamInput.fill("https://spotify.link/partyJam2026");
  await page.getByRole("button", { name: "Share Jam" }).click();
  await expect(page.locator(".music-dock .spotify-qr-img")).toHaveAttribute("src", /^data:image\/png/);
  await expect(page.locator(".music-dock .spotify-qr-url")).toHaveText("https://spotify.link/partyJam2026");
  await page.getByRole("button", { name: /Collapse/i }).click();

  await openModule(page, "TV Stage");
  await expect(page.getByRole("heading", { name: /Now Playing & Spotify Jam/i })).toBeVisible();
  await expect(page.locator(".spotify-qr-url").last()).toHaveText(
    "https://spotify.link/partyJam2026"
  );

  // With a Jam and the party player silent, its playlist, upload and controls step aside.
  const guest = await app.openAs(app.party.guests[0]!);
  await showMusicDock(guest);
  await expect(guest.locator(".music-dock__source")).toHaveText("Spotify Jam");
  await expect(guest.getByRole("button", { name: "Play", exact: true })).toHaveCount(0);
  await expect(guest.getByRole("button", { name: /Playlist \/ Add/i })).toHaveCount(0);
  await guest.locator(".music-dock__bar").getByRole("button", { name: "Spotify Jam" }).click();
  await expect(guest.getByRole("button", { name: /Upload/i })).toHaveCount(0);
  await expect(guest.locator(".music-track-row")).toHaveCount(0);
  // The only failed request is the playlist link refused on purpose above.
  expect(app.errors).toEqual([expect.stringContaining("400")]);
});
