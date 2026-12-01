import type { Page } from "@playwright/test";
import { expect, test, type App } from "./support/fixtures.js";

interface Room {
  code: string;
  url: string;
}

/** Opens a werewolf match through the API with the given number of players. */
async function startWerewolf(app: App, players: number): Promise<Room> {
  const code = await app.party.openRoom([]);
  const url = `/api/rooms/${code}/game`;
  const users = [...app.party.guests];
  while (users.length < players) users.push(app.party.addUser(`Extra ${users.length + 1}`));
  for (const user of users.slice(0, players)) {
    await app.party.call(user, "POST", `/api/rooms/${code}/join`);
  }
  await app.party.call(app.party.host, "POST", `${url}/lobby`, { kind: "werewolf" });
  for (const user of users.slice(0, players)) await app.party.call(user, "POST", `${url}/seat`);
  await app.party.call(app.party.host, "POST", `${url}/start`);
  return { code, url };
}

/** The host skips phases until the match reaches the given one. */
async function skipTo(app: App, room: Room, phase: string): Promise<void> {
  for (let guard = 0; guard < 30; guard += 1) {
    const game = (await app.party.call(app.party.host, "GET", room.url)).json().data.game;
    if (game.play.phase === phase) return;
    await app.party.call(app.party.host, "POST", `${room.url}/advance`, { seq: game.seq });
  }
  throw new Error(`never reached ${phase}`);
}

async function noVerticalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => {
    const table = document.querySelector<HTMLElement>(".game-table")!;
    const box = table.getBoundingClientRect();
    const seats = [...document.querySelectorAll<HTMLElement>(".gt-seat")].map((s) => s.getBoundingClientRect());
    const footer = document.querySelector<HTMLElement>(".gt-actions")!.getBoundingClientRect();
    return {
      page: document.documentElement.scrollHeight - document.documentElement.clientHeight,
      tableFitsWindow: Math.round(box.height) <= window.innerHeight,
      seatsInside: seats.every((r) => r.top >= box.top - 1 && r.bottom <= footer.top + 1),
      footerInside: footer.bottom <= window.innerHeight + 1,
    };
  });
  expect(overflow).toEqual({ page: 0, tableFitsWindow: true, seatsInside: true, footerInside: true });
}

test.describe("The match on one screen", () => {
  test("twelve players, their seats and the controls fit a phone without scrolling", async ({ app, isMobile }) => {
    test.skip(!isMobile, "phone layout");
    const room = await startWerewolf(app, 12);
    await skipTo(app, room, "night_wolf");
    const page = await app.openAs(app.party.guests[0]!, { path: "/games" });
    await expect(page.locator(".game-table")).toBeVisible();
    await expect(page.locator(".gt-seat")).toHaveCount(12);
    await noVerticalScroll(page);

    // The controls of a later phase fit as well.
    await skipTo(app, room, "day_discuss");
    await expect(page.locator(".gt-seat--speaking")).toHaveCount(1);
    await noVerticalScroll(page);
    expect(app.errors).toEqual([]);
  });

  test("the day's speakers take turns in a random order and only the speaker may end a turn", async ({ app }) => {
    const room = await startWerewolf(app, 6);
    await skipTo(app, room, "day_discuss");
    const players = app.party.guests;
    const views = await Promise.all(
      players.map(async (user) => (await app.party.call(user, "GET", room.url)).json().data.game)
    );
    const speaking = views.map((game) => game.play.prompt?.action === "end_speech");
    expect(speaking.filter(Boolean)).toHaveLength(1);

    // A stranger's attempt is refused; the speaker's own tap moves the turn on.
    const speaker = players[speaking.indexOf(true)]!;
    const other = players[speaking.indexOf(false)]!;
    const seq = views[0].seq;
    const refused = await app.party.call(other, "POST", `${room.url}/actions`, { seq, action: { type: "end_speech" } });
    expect(refused.statusCode).toBe(409);
    const ended = await app.party.call(speaker, "POST", `${room.url}/actions`, { seq, action: { type: "end_speech" } });
    expect(ended.statusCode).toBe(200);
    expect(ended.json().data.game.play.speech.currentUserId).not.toBe(speaker.userId);
  });

  test("everybody sees the same effects when night falls and when dawn breaks", async ({ app }) => {
    const room = await startWerewolf(app, 6);
    const spectator = await app.openAs(app.party.guests[0]!, { path: "/games" });
    const second = await app.openAs(app.party.guests[1]!, { path: "/games" });
    // Both phones must have seen the match before it moves: what they find on arrival is history.
    for (const page of [spectator, second]) {
      await expect(page.locator(".game-table, .game-stage-hero")).toBeVisible();
    }

    // Role confirmation is skipped by the host; the first night then begins (no guard at six).
    await skipTo(app, room, "night_wolf");
    // Nobody agreed on a target, so the night passes quietly and dawn breaks.
    await skipTo(app, room, "day_discuss");
    for (const page of [spectator, second]) {
      await expect(page.locator('[data-effect="night_peaceful"]')).toBeVisible();
    }
    await expect(spectator.locator('[data-effect="night_peaceful"]')).toHaveCount(0, { timeout: 8000 });

    // The day ends without a vote and the next night falls over everybody at once.
    await skipTo(app, room, "night_wolf");
    for (const page of [spectator, second]) {
      await expect(page.locator('[data-effect="night_fall"]')).toBeVisible();
    }
    expect(app.errors).toEqual([]);
  });
});
