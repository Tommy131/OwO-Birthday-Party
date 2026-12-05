import type { Page } from "@playwright/test";
import { expect, openModule, showMusicDock, test, type App } from "./support/fixtures.js";

const TITLE = "Everything I Wanted To Say On Your Birthday Night (Remastered Anniversary Edition)";
const SUNG = "Wir wünschen dir von Herzen alles Gute zum Geburtstag, du bist wunderbar";

// A stand-in Spotify account playing a song whose title and lyrics are as long as they get.
test.use({
  partyOptions: {
    config: { spotifyClientId: "id", spotifyClientSecret: "secret" },
    deps: {
      lyricsPort: {
        find: async () => ({
          duration: 245,
          instrumental: false,
          plainLyrics: null,
          syncedLyrics: `[00:05.00]Candles on the table, friends around the room\n[00:20.00]${SUNG}\n[02:00.00]Blow them out and make a wish`,
        }),
      },
      spotifyPort: {
        authorizeUrl: (state: string) => `https://accounts.spotify.test/?state=${state}`,
        exchangeCode: async () => ({ access_token: "a", expires_in: 3600, refresh_token: "r" }),
        refresh: async () => ({ access_token: "a", expires_in: 3600 }),
        currentlyPlaying: async () => ({
          is_playing: false,
          progress_ms: 31_000,
          item: {
            name: TITLE,
            duration_ms: 245_000,
            artists: [{ name: "The Very Long Named Orchestra" }, { name: "Featured Friend" }],
            album: { name: "Cake", images: [] },
          },
        }),
      },
    },
  },
});

/** Room, television account, connected Spotify, a Jam link and a running countdown. */
async function playMusic(app: App) {
  const { party } = app;
  const code = await party.openRoom(party.guests.slice(0, 2));
  const tv = party.addUser("Living room TV");
  await party.call(tv, "POST", `/api/rooms/${code}/join`);
  await party.call(party.host, "PUT", "/api/screen/account", { userId: tv.userId });
  const connect = await party.call(party.host, "GET", "/api/spotify/connect");
  const state = new URL(String(connect.headers.location)).searchParams.get("state")!;
  await party.call(party.host, "GET", `/api/spotify/callback?state=${state}&code=c`);
  await party.call(party.host, "PUT", "/api/player/jam", {
    url: "https://spotify.link/abc123",
    label: "Party Jam",
  });
  await party.call(party.host, "PUT", "/api/countdown", {
    cakeTimeUtc: new Date(Date.now() + 3 * 3_600_000).toISOString(),
  });
  return { tv };
}

/** Song parts that reach past the right edge of the card holding them. */
function spilling(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      [...document.querySelectorAll(".screen-music__spotify, .screen-music__info, .screen-lyrics")]
        .filter((element) => element.getClientRects().length > 0)
        .filter((element) => {
          const card = element.closest(".party-card, .music-dock__drawer")!;
          return element.getBoundingClientRect().right > card.getBoundingClientRect().right + 1;
        }).length
  );
}

async function bottomOf(page: Page, selector: string): Promise<number> {
  const box = (await page.locator(selector).first().boundingBox())!;
  return box.y + box.height;
}

for (const height of [720, 1080]) {
  test(`the ${height}p television keeps the codes and the sung line in view`, async ({
    app,
    isMobile,
  }, testInfo) => {
    test.skip(isMobile, "the television is a large screen");
    const { tv } = await playMusic(app);
    const page = await app.openAs(tv, { viewport: { width: (height * 16) / 9, height } });
    const sung = page.locator(".screen-lyrics__now");
    await expect(sung).toHaveText(SUNG, { timeout: 15_000 });
    expect(await spilling(page)).toBe(0);
    expect(await bottomOf(page, ".tv-presentation__qr .spotify-qr-img")).toBeLessThanOrEqual(height);
    expect(await bottomOf(page, ".screen-lyrics__now")).toBeLessThanOrEqual(
      await bottomOf(page, ".tv-presentation__side .screen-music")
    );
    // A small wave sits in the card's corner, clear of the words.
    const corner = (await page.locator(".screen-music .waveform--corner").boundingBox())!;
    const words = (await page.locator(".tv-presentation__side .screen-lyrics__window").boundingBox())!;
    expect(corner.width).toBeGreaterThan(40);
    expect(corner.y + corner.height).toBeLessThanOrEqual(words.y);
    // Scrolling wishes stay in the picture column, clear of the countdown and the codes.
    const lane = (await page.locator(".danmaku").boundingBox())!;
    const side = (await page.locator(".tv-presentation__side").boundingBox())!;
    expect(lane.x + lane.width).toBeLessThanOrEqual(side.x);
    // The two codes share one place and take turns, with nothing to press.
    const codes = page.locator(".screen-codes");
    await expect(codes.locator(".spotify-qr-card:visible")).toHaveCount(1);
    await expect(codes.getByRole("button")).toHaveCount(0);
    const jam = codes.getByText("Party Jam");
    await expect(jam).toBeVisible({ timeout: 8_000 });
    await expect(codes.locator(".spotify-qr-card:visible")).toHaveCount(1);
    expect(await bottomOf(page, ".screen-codes")).toBeLessThanOrEqual(height);
    await expect(jam).toBeHidden({ timeout: 8_000 });
    await page.screenshot({ path: testInfo.outputPath(`television-${height}.png`) });

    await app.party.call(app.party.host, "PATCH", "/api/screen/state", { mode: "music" });
    await expect(page.locator(".tv-presentation__photo .screen-lyrics__now")).toHaveText(SUNG);
    expect(await bottomOf(page, ".screen-codes")).toBeLessThanOrEqual(height);
    expect(await spilling(page)).toBe(0);
    await page.screenshot({ path: testInfo.outputPath(`music-${height}.png`) });
  });
}

/** Where every card of the side column sits, rounded to whole pixels. */
function sideColumn(page: Page): Promise<number[][]> {
  return page.locator(".tv-presentation__side > *").evaluateAll((cards) =>
    cards.map((card) => {
      const box = card.getBoundingClientRect();
      return [box.left, box.top, box.width, box.height].map(Math.round);
    })
  );
}

test("presentation mode lays out the same show as the television", async ({ app, isMobile }) => {
  test.skip(isMobile, "the television is a large screen");
  const { tv } = await playMusic(app);
  const viewport = { width: 1536, height: 730 };
  const screen = await app.openAs(tv, { viewport });
  const host = await app.openAs(app.party.host, { viewport });
  await openModule(host, "TV Stage");
  await host.getByRole("button", { name: "Presentation mode" }).click();
  const presented = host.getByTestId("tv-presentation");
  for (const page of [screen, host]) {
    await expect(page.locator(".tv-presentation__side .screen-lyrics__now")).toHaveText(SUNG, {
      timeout: 15_000,
    });
  }
  await expect.poll(async () => sideColumn(host)).toEqual(await sideColumn(screen));
  await expect(presented.locator(".danmaku")).toHaveCount(1);
  expect(await bottomOf(host, ".screen-codes")).toBeLessThanOrEqual(viewport.height);
  // The way out stands clear of the side column.
  const exit = (await presented.locator(".tv-presentation__exit").boundingBox())!;
  const side = (await presented.locator(".tv-presentation__side").boundingBox())!;
  expect(exit.x + exit.width).toBeLessThan(side.x);
});

test.describe("a song nobody has written the words of", () => {
  test.use({
    partyOptions: async ({ partyOptions }, use) => {
      await use({
        ...partyOptions,
        deps: { ...partyOptions.deps, lyricsPort: { find: async () => null } },
      });
    },
  });

  test("shows a wave where the words would be", async ({ app, isMobile }, testInfo) => {
    test.skip(isMobile, "the television is a large screen");
    const { tv } = await playMusic(app);
    const page = await app.openAs(tv, { viewport: { width: 1920, height: 1080 }, colorScheme: "dark" });
    const wave = page.locator(".screen-music .waveform--stage");
    await expect(wave).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("No lyrics found for this song")).toBeVisible();
    expect((await wave.boundingBox())!.height).toBeGreaterThan(120);
    expect(await spilling(page)).toBe(0);
    await page.screenshot({ path: testInfo.outputPath("wave-side.png") });

    await app.party.call(app.party.host, "PATCH", "/api/screen/state", { mode: "karaoke" });
    const big = page.locator(".karaoke .waveform--stage");
    await expect(big).toBeVisible();
    expect((await big.boundingBox())!.height).toBeGreaterThan(400);
    await page.screenshot({ path: testInfo.outputPath("wave-karaoke.png") });
  });
});

test("a long song stays inside its card on the living-room page", async ({ app }) => {
  await playMusic(app);
  const page = await app.openAs(app.party.host);
  await openModule(page, "TV Stage");
  await expect(page.locator(".screen-lyrics__now")).toHaveText(SUNG, { timeout: 15_000 });
  expect(await spilling(page)).toBe(0);
});

test("the open player shows a short song card and stays inside the window", async ({
  app,
  isMobile,
}) => {
  await playMusic(app);
  const viewport = isMobile ? { width: 320, height: 700 } : { width: 900, height: 520 };
  const page = await app.openAs(app.party.host, { viewport });
  if (isMobile) await showMusicDock(page);
  else await expect(page.locator(".music-dock__source")).toBeAttached({ timeout: 15_000 });
  await page.locator(".music-dock__bar").getByRole("button", { name: "Spotify Jam" }).click();
  const card = page.locator(".music-dock__spotify");
  await expect(card).toBeVisible({ timeout: 15_000 });
  expect((await card.boundingBox())!.height).toBeLessThanOrEqual(150);
  expect((await page.locator(".music-dock__drawer").boundingBox())!.y).toBeGreaterThanOrEqual(0);
  expect(await spilling(page)).toBe(0);
});
