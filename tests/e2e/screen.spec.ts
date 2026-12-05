import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, makePng, openModule, openPlayer, test } from "./support/fixtures.js";

// A stand-in Spotify account with one paused song.
test.use({
  partyOptions: {
    config: { spotifyClientId: "id", spotifyClientSecret: "secret" },
    deps: {
      lyricsPort: {
        find: async () => ({
          duration: 200,
          instrumental: false,
          plainLyrics: null,
          syncedLyrics: "[00:10.00]first line\n[01:00.00]the line being sung\n[01:30.00]next line",
        }),
      },
      spotifyPort: {
        authorizeUrl: (state: string) => `https://accounts.spotify.test/?state=${state}`,
        exchangeCode: async () => ({
          access_token: "a",
          expires_in: 3600,
          refresh_token: "r",
          scope: "user-read-currently-playing user-modify-playback-state",
        }),
        search: async () => ({
          tracks: {
            items: [
              {
                id: "S".repeat(22),
                name: "Birthday Song",
                duration_ms: 200_000,
                artists: [{ name: "The Candles" }],
                album: { images: [] },
              },
            ],
          },
        }),
        queue: async () => {},
        refresh: async () => ({ access_token: "a", expires_in: 3600 }),
        currentlyPlaying: async () => ({
          is_playing: false,
          progress_ms: 65_000,
          item: {
            id: "S".repeat(22),
            name: "Birthday Song",
            duration_ms: 200_000,
            artists: [{ name: "The Candles" }],
            album: { name: "Cake", images: [] },
          },
        }),
      },
    },
  },
});

async function seriousViolations(page: Page): Promise<string[]> {
  await page.waitForTimeout(600);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  return results.violations
    .filter((v) => v.impact === "critical" || v.impact === "serious")
    .map((v) => `${v.id} → ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

test("the screen account shows the party, the host steers it and phones go quiet", async ({
  app,
  isMobile,
}, testInfo) => {
  test.skip(Boolean(isMobile), "the television is a large screen");
  test.setTimeout(120_000);
  const { party } = app;
  const code = await party.openRoom(party.guests.slice(0, 4));
  const tvUser = party.addUser("Living room TV");
  const connect = await party.call(party.host, "GET", "/api/spotify/connect");
  const spotifyState = new URL(String(connect.headers.location)).searchParams.get("state")!;
  await party.call(party.host, "GET", `/api/spotify/callback?state=${spotifyState}&code=c`);
  await party.call(party.host, "PUT", "/api/screen/account", { userId: tvUser.userId });
  await party.call(party.host, "POST", `/api/rooms/${code}/photos`, {
    imageBase64: `data:image/png;base64,${makePng(640, 480).toString("base64")}`,
    captionText: "Cake",
    wishOriginal: "Happy birthday!",
    naturalWidth: 640,
    naturalHeight: 480,
  });
  for (const [guest, text] of [
    [party.guests[0]!, "Happy birthday! 🎉"],
    [party.guests[1]!, "Alles Gute zum Geburtstag"],
    [party.guests[2]!, "生日快乐"],
  ] as const) {
    await party.call(guest, "POST", `/api/rooms/${code}/danmu`, { text, locale: "en" });
  }

  const tv = await app.openAs(tvUser, {
    viewport: { width: 1920, height: 1080 },
    colorScheme: "dark",
    reducedMotion: "no-preference",
  });
  await expect(tv.getByTestId("tv-presentation")).toBeVisible();
  await expect(tv.locator("nav")).toHaveCount(0);
  await expect(tv.getByRole("img", { name: "Cake" })).toBeVisible();
  await expect(tv.locator(".danmaku__item")).toHaveCount(3);
  await tv.getByRole("button", { name: "Start the show" }).click();
  await expect(tv.getByRole("button", { name: "Start the show" })).toHaveCount(0);
  await tv.waitForTimeout(6000);
  await tv.screenshot({ path: testInfo.outputPath("screen-photos.png") });

  // A guest who listens on their phone is told the television is doing it.
  const game = `/api/rooms/${code}/game`;
  await party.call(party.host, "POST", `${game}/lobby`, { kind: "undercover" });
  for (const guest of party.guests.slice(0, 4)) await party.call(guest, "POST", `${game}/seat`);
  await party.call(party.host, "POST", `${game}/start`);
  await expect(tv.locator(".tv-presentation__game")).toBeVisible();
  await tv.waitForTimeout(1500);
  await tv.screenshot({ path: testInfo.outputPath("screen-game.png") });

  const phone = await app.openAs(party.guests[0]!, { viewport: { width: 390, height: 844 } });
  await openModule(phone, "Party Games");
  const voice = phone.getByRole("button", { name: /^Voice:/ }).first();
  // The phone's match is the one-screen table; its tools sit in the menu.
  if (!(await voice.isVisible().catch(() => false))) {
    await phone.getByRole("button", { name: "Menu", exact: true }).click();
  }
  await voice.click();
  await expect(phone.getByText("The shared screen is speaking")).toBeVisible();
  await phone.screenshot({ path: testInfo.outputPath("phone-muted.png") });

  const host = await app.openAs(party.host);
  await openModule(host, "TV Stage");
  await expect(host.getByRole("heading", { name: "Screen remote" })).toBeVisible();
  expect(await seriousViolations(host)).toEqual([]);
  await host.getByRole("button", { name: "Music", exact: true }).click();
  await expect(tv.getByRole("heading", { name: "Now playing" })).toBeVisible();
  await tv.screenshot({ path: testInfo.outputPath("screen-music.png") });
  await host.screenshot({ path: testInfo.outputPath("host-remote.png"), fullPage: true });
  await expect(tv.getByText("3:20", { exact: true })).toBeVisible({ timeout: 12_000 });
  await expect(tv.getByText("1:05", { exact: true })).toBeVisible();
  await expect(tv.getByText("Paused")).toBeVisible();
  await expect(tv.locator(".screen-lyrics__now")).toHaveText("the line being sung");
  await tv.screenshot({ path: testInfo.outputPath("screen-spotify.png") });
  expect(await seriousViolations(tv)).toEqual([]);

  // A guest's music player names the same song.
  const guest = await app.openAs(party.guests[1]!);
  await expect(guest.locator(".music-dock__title")).toHaveText("Birthday Song", {
    timeout: 12_000,
  });
  await expect(guest.locator(".music-dock__open .music-dock__progress")).toContainText("3:20");
  await openPlayer(guest);
  // Nothing in the bar pretends to control Spotify.
  await expect(guest.locator(".music-dock__skip")).toHaveCount(0);
  await expect(guest.locator(".music-dock__volume")).toHaveCount(0);
  // The guest asks for a song; the screens then say who did.
  await guest.getByRole("tab", { name: "Request a song" }).click();
  await expect(guest.locator(".music-dock__spotify").getByText("3:20")).toBeVisible();
  await guest.getByRole("searchbox", { name: /Search for a song/ }).fill("birthday");
  await guest.getByRole("button", { name: "Search", exact: true }).click();
  await guest.getByRole("button", { name: "Add Birthday Song" }).click();
  await expect(guest.getByText("Added to the queue: Birthday Song")).toBeVisible();
  await guest.screenshot({ path: testInfo.outputPath("guest-player.png") });
  await expect(tv.getByText("Requested by Friend 2").first()).toBeVisible({ timeout: 12_000 });
  expect(await seriousViolations(guest)).toEqual([]);

  // Karaoke: the words take the whole screen.
  await party.call(party.host, "PATCH", "/api/screen/state", { mode: "karaoke" });
  await expect(tv.locator(".karaoke .screen-lyrics__now")).toHaveText("the line being sung");
  await tv.waitForTimeout(1200);
  await tv.screenshot({ path: testInfo.outputPath("screen-karaoke.png") });
  expect(await seriousViolations(tv)).toEqual([]);
  await party.call(party.host, "PATCH", "/api/screen/state", { mode: "auto" });

  // The countdown reaching zero is celebrated.
  await party.call(party.host, "PUT", "/api/countdown", {
    cakeTimeUtc: new Date(Date.now() + 4000).toISOString(),
  });
  await expect(tv.getByTestId("cake-show")).toBeVisible({ timeout: 12_000 });
  await tv.waitForTimeout(1500);
  await tv.screenshot({ path: testInfo.outputPath("screen-cake.png") });
  // The screen has nobody to click: no buttons, and the show plays on by itself.
  await expect(tv.getByTestId("cake-show").getByRole("button")).toHaveCount(0);
  await expect(tv.getByTestId("cake-show").getByRole("status")).toHaveText(/pieces, one for everyone/, {
    timeout: 15_000,
  });
  await tv.screenshot({ path: testInfo.outputPath("screen-cake-cut.png") });
  // The phones saw it too; back to the party on each.
  for (const page of [host, guest, phone]) {
    await page.getByRole("button", { name: "Back to the party" }).click();
  }

  // The host's living-room page shows the same song, also while presenting.
  await expect(host.locator(".screen-music__info").getByText("Birthday Song")).toBeVisible({
    timeout: 12_000,
  });
  await expect(host.locator(".screen-lyrics__now")).toHaveText("the line being sung");
  await host.screenshot({ path: testInfo.outputPath("host-page-music.png"), fullPage: true });
  await host.getByRole("button", { name: /Present/ }).first().click();
  const presented = host.getByTestId("tv-presentation");
  await expect(presented.getByText("Birthday Song")).toBeVisible();
  await expect(presented.getByText("Happy birthday! 🎉")).toBeVisible();
  await host.screenshot({ path: testInfo.outputPath("host-presentation.png") });

  // Without the television the phone speaks again, also with its menu closed.
  await phone.keyboard.press("Escape");
  const asked = phone.waitForRequest(
    (r) => r.url().endsWith("/api/voice/clips") && r.method() === "POST"
  );
  await party.call(party.host, "PATCH", "/api/screen/state", { narration: false });
  await asked;
  expect(app.errors).toEqual([]);
});
