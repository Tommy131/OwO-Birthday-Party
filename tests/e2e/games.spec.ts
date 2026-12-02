import type { Page } from "@playwright/test";
import { createRoom, expect, openModule, test, type App } from "./support/fixtures.js";

async function openArena(
  app: App,
  guests: number
): Promise<{ host: Page; players: Page[]; code: string }> {
  const host = await app.openAs(app.party.host);
  const code = await createRoom(host);
  await openModule(host, "Party Games");
  const players: Page[] = [];
  for (const user of app.party.guests.slice(0, guests)) {
    const page = await app.openAs(user);
    await expect(page.getByText("Live Sync Connected")).toBeVisible();
    await openModule(page, "Party Games");
    players.push(page);
  }
  return { host, players, code };
}

async function openLobby(host: Page, game: "werewolf" | "undercover"): Promise<void> {
  await host
    .locator(`[data-game="${game}"]`)
    .getByRole("button", { name: "Open waiting room" })
    .click();
  // Everybody, the host included, is shown how to play on the first visit.
  await host.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
}

async function takeSeat(player: Page): Promise<void> {
  await player.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
  await player.getByRole("button", { name: "Join the game" }).click();
  await expect(player.getByRole("button", { name: "Leave the game" })).toBeVisible();
}

const results = { count: 0 };

/** Performs whatever the player's screen currently asks for. Returns false if nothing is open. */
async function actIfAsked(player: Page): Promise<boolean> {
  // A phone shows the whole match on one screen (the table); a desktop shows the ordinary page.
  const table = (await player.locator(".game-table").count()) > 0;
  const panel = player.locator(table ? ".gt-actions" : ".game-turn-card__actions");
  const clickable = async (name: string) => {
    const button = panel.getByRole("button", { name, exact: true });
    if ((await button.count()) && (await button.isEnabled())) {
      await button.click();
      return true;
    }
    return false;
  };
  // A private result is shown right after acting; dismissing it is part of playing.
  const result = panel.locator(".game-result");
  if (await result.count()) {
    results.count += 1;
    await result.getByRole("button", { name: "Got it" }).click();
    return true;
  }
  for (const name of [
    "I have seen my role",
    "I have seen my word",
    "I said it out loud",
    "I'm done",
    "Do nothing",
    "Do not shoot",
  ]) {
    if (await clickable(name)) return true;
  }
  if (table) {
    // Seats are the buttons to press; the pack must pick the same one, so everybody takes the first.
    const seats = player.locator(".gt-seat--target:not([disabled])");
    if ((await seats.count()) && !(await player.locator(".gt-seat--selected").count())) {
      await seats.first().click();
      for (const name of ["Vote", "Attack", "Inspect", "Protect", "Shoot"]) {
        if (await clickable(name)) return true;
      }
    }
    return false;
  }
  const targets = panel.locator(".game-targets__list button");
  const alreadyChose = await panel.getByText(/^Your choice:/).count();
  if ((await targets.count()) && !alreadyChose) {
    await targets.first().click();
    for (const name of ["Vote", "Attack", "Inspect", "Protect", "Shoot"]) {
      if (await clickable(name)) return true;
    }
  }
  return false;
}

/** The host moves a stuck phase along; on the table the control sits in the menu sheet. */
async function skipPhase(host: Page): Promise<void> {
  const menu = host.getByRole("button", { name: "Menu", exact: true });
  const onTable = (await menu.count()) > 0;
  if (onTable) await menu.click({ timeout: 2000 }).catch(() => {});
  const skip = host.getByRole("button", { name: "Skip waiting / next phase" }).first();
  await skip.click({ timeout: 2000 }).catch(() => {});
  await host
    .locator(".party-modal")
    .getByRole("button", { name: "Skip waiting / next phase" })
    .click({ timeout: 1000 })
    .catch(() => {});
  if (onTable) {
    await host.locator(".gt-sheet").getByRole("button", { name: "Close", exact: true }).click({ timeout: 1000 }).catch(() => {});
  }
}

async function playToTheEnd(host: Page, players: Page[]): Promise<void> {
  const report = host.locator('h2:has-text("Match report"), .gt-bubble--report');
  for (let turn = 0; turn < 300; turn += 1) {
    if (await report.first().isVisible()) return;
    let acted = false;
    for (const player of players) {
      // The match can advance while we look; a vanished button is simply the next phase.
      acted = (await actIfAsked(player).catch(() => false)) || acted;
    }
    if (!acted) {
      await host.waitForTimeout(250);
      if (!(await report.first().isVisible())) await skipPhase(host);
    }
  }
  throw new Error("The match did not finish");
}

test.describe("Party games", () => {
  test.setTimeout(150_000);

  test("waiting room, host-only start and a full round of Undercover", async ({ app }) => {
    const { host, players } = await openArena(app, 4);
    await expect(players[0]!.getByRole("button", { name: "Open waiting room" })).toHaveCount(0);
    await openLobby(host, "undercover");

    const start = host.getByRole("button", { name: "Start game" });
    await expect(start).toBeDisabled();
    for (const player of players.slice(0, 3)) await takeSeat(player);
    await expect(host.getByText("1 more player(s) needed")).toBeVisible();
    await expect(start).toBeDisabled();
    await takeSeat(players[3]!);
    await expect(start).toBeEnabled();
    for (const player of players) {
      await expect(player.getByRole("button", { name: "Start game" })).toHaveCount(0);
      await expect(player.getByRole("button", { name: "End game" })).toHaveCount(0);
    }

    await start.click();
    await expect(
      players[0]!.locator('[aria-label="Hold to Peek Secret Card"], .gt-peek')
    ).toBeVisible();
    await playToTheEnd(host, players);
    // The report writes itself, in the language each player reads.
    await expect(
      players[1]!
        .locator(".party-card--highlight [role=status], .gt-bubble--report")
        .filter({ hasText: "Game over" })
    ).toBeVisible();
    expect(app.errors).toEqual([]);
  });

  test("a full round of Werewolf on six phones", async ({ app }) => {
    const { host, players } = await openArena(app, 6);
    await openLobby(host, "werewolf");
    for (const player of players) await takeSeat(player);
    await host.getByRole("button", { name: "Start game" }).click();

    // Nobody is sent into the night before everyone has read their role.
    for (const player of players) {
      await expect(player.getByText("Read your role").first()).toBeVisible();
      // Every role has the same private drawer, so having one gives nothing away.
      await expect(player.locator(".game-private, .game-table")).toHaveCount(1);
    }
    for (const player of players.slice(0, 5)) {
      await player.getByRole("button", { name: "I have seen my role" }).click();
    }
    await expect(players[5]!.getByRole("button", { name: "I have seen my role" })).toBeEnabled();
    await expect(players[0]!.getByText("Night · Werewolves")).toHaveCount(0);
    await players[5]!.getByRole("button", { name: "I have seen my role" }).click();
    await expect(players[0]!.getByText("Night · Werewolves").first()).toBeVisible();

    results.count = 0;
    await playToTheEnd(host, players);
    expect(results.count).toBeGreaterThan(0);
    await expect(players[0]!.locator(".game-stage-hero h2, .gt-narration")).toContainText(/win/i);
    expect(app.errors).toEqual([]);
  });

  test("the tutorial animates and speaks the chosen language", async ({ app }) => {
    const host = await app.openAs(app.party.host, { reducedMotion: "no-preference" });
    await createRoom(host);
    await openModule(host, "Party Games");
    await host
      .locator('[data-game="werewolf"]')
      .getByRole("button", { name: "How to play" })
      .click();
    const dialog = host.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Village against werewolves" })).toBeVisible();
    expect(
      await dialog
        .locator(".tutorial-scene__actor")
        .first()
        .evaluate((el) => el.getAnimations().length)
    ).toBeGreaterThan(0);

    // Autoplay moves on by itself.
    await expect(dialog.getByRole("heading", { name: "Take a seat" })).toBeVisible({
      timeout: 20_000,
    });
    await expect(dialog.getByText("6 to 15 players")).toBeVisible();

    for (const [locale, heading] of [
      ["zh-CN", "先入座"],
      ["de", "Nimm Platz"],
      ["id", "Ambil tempat"],
    ] as const) {
      await dialog.locator("select").selectOption(locale);
      await expect(dialog.getByRole("heading", { name: heading })).toBeVisible();
    }
    await host.keyboard.press("Escape");
    await expect(host.getByRole("dialog")).toHaveCount(0);
    expect(app.errors).toEqual([]);
  });

  test("unseated players are not forced to spectate, see lobby in-game status, and menu/vote feedback work", async ({
    app,
    isMobile,
  }) => {
    const { host, players } = await openArena(app, 6);
    await openLobby(host, "undercover");
    for (const player of players.slice(0, 4)) await takeSeat(player);
    await host.getByRole("button", { name: "Start game" }).click();

    // Unseated player 5 sees the room match hub instead of being forced into spectator mode.
    const outsider = players[4]!;
    const closeDialogIfOpen = async (page: Page) => {
      const closeBtn = page.getByRole("dialog").getByRole("button", { name: "Close", exact: true });
      if (await closeBtn.isVisible().catch(() => false)) {
        await closeBtn.click();
      }
    };
    await closeDialogIfOpen(outsider);
    await expect(outsider.getByRole("heading", { name: "Matches in this room" })).toBeVisible();
    await expect(outsider.getByRole("button", { name: "Watch live" })).toBeVisible();

    // Outsider can choose to watch live, then return to the game list anytime.
    await outsider.getByRole("button", { name: "Watch live" }).click();
    if (isMobile) {
      await expect(outsider.locator(".game-table")).toBeVisible();
      await outsider.getByRole("button", { name: "Leave the table view" }).click();
    } else {
      await expect(outsider.getByRole("button", { name: /Back to game list/ })).toBeVisible();
      await outsider.getByRole("button", { name: /Back to game list/ }).click();
    }
    await expect(outsider.getByRole("heading", { name: "Matches in this room" })).toBeVisible();

    // Unseated host returns to the game hub and opens a concurrent Trivia match.
    if (isMobile) {
      await host.getByRole("button", { name: "Leave the table view" }).click();
    } else {
      await host.getByRole("button", { name: /Back to game list/ }).click();
    }
    await host
      .locator('[data-game="trivia"]')
      .getByRole("button", { name: "Open waiting room" })
      .click();
    await closeDialogIfOpen(host);
    await expect(outsider.getByRole("button", { name: "Join the game" })).toBeVisible();
    await outsider.getByRole("button", { name: "Join the game" }).click();
    await closeDialogIfOpen(outsider);
    await expect(outsider.getByRole("button", { name: "Leave the game" })).toBeVisible();

    // Lobby shows "In game: Who is the Undercover?" for players seated in the active match.
    await openModule(host, "Party Lobby");
    await expect(host.getByText("In game: Who is the Undercover?").first()).toBeVisible();

    // Mobile table menu sheet in Undercover hides empty secret notes and closes cleanly with Escape.
    if (isMobile) {
      await players[0]!.getByRole("button", { name: "Menu", exact: true }).click();
      const sheet = players[0]!.locator(".gt-sheet");
      await expect(sheet).toBeVisible();
      await expect(sheet.getByText("My secret notes")).toHaveCount(0);
      await players[0]!.keyboard.press("Escape");
      await expect(sheet).toHaveCount(0);
    }

    expect(app.errors).toEqual([]);
  });
});

test("a waiting room opened by the host appears for everyone without a reload", async ({ app }) => {
  const { host, players } = await openArena(app, 2);
  await openLobby(host, "undercover");
  for (const player of players) {
    await expect(player.getByRole("button", { name: "Join the game" })).toBeVisible();
  }
});

test("a waiting room is announced on other tabs and listed after leaving the lobby view", async ({
  app,
}) => {
  const { host, players } = await openArena(app, 1);
  const guest = players[0]!;
  await openModule(guest, "Party Lobby");
  await openLobby(host, "undercover");
  await expect(guest.getByText(/waiting room/i).first()).toBeVisible();
  await guest.getByRole("button", { name: "Join", exact: true }).click();
  await expect(guest.getByRole("button", { name: "Join the game" })).toBeVisible();
});

test("a waiting room that opens while a player looks at another game is offered to them", async ({
  app,
}) => {
  await app.party.call(app.party.host, "PATCH", "/api/setup/settings", {
    firstUserOnlyAdmin: true,
    roomCreationPolicy: "admin_only",
    gameControlPolicy: "all_members",
  });
  const { host, players, code } = await openArena(app, 2);
  const [viewer, opener] = [players[0]!, app.party.guests[1]!];
  await openLobby(host, "undercover");
  const lobby = `/api/rooms/${code}/game/lobby`;
  const second = await app.party.call(opener, "POST", lobby, { kind: "werewolf" });
  expect(second.statusCode).toBe(201);

  // Two waiting rooms: the viewer picks one and stays on it.
  await viewer.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
  await viewer
    .getByRole("listitem")
    .filter({ hasText: "Who Is the Undercover?" })
    .getByRole("button", { name: "View lobby" })
    .click();
  await expect(viewer.getByRole("button", { name: "Join the game" })).toBeVisible();

  const secondId = second.json().data.games.find((g: { kind: string }) => g.kind === "werewolf").gameId;
  await app.party.call(opener, "POST", `/api/rooms/${code}/game/end?gameId=${secondId}`);
  await app.party.call(opener, "POST", lobby, { kind: "werewolf" });

  await expect(viewer.getByText(/waiting room for .* is open/i)).toBeVisible();
});

test("the game catalog switches sideways: tabs, arrows and keys", async ({ app, isMobile }) => {
  const host = await app.openAs(app.party.host);
  await createRoom(host);
  await openModule(host, "Party Games");
  const carousel = host.getByRole("region", { name: "Games" });
  const current = carousel.locator('.game-carousel__tabs [aria-current="true"]');
  await expect(current).toHaveText("Werewolf (AI Narrator)");

  await carousel.locator(".game-carousel__track").focus();
  await host.keyboard.press("ArrowRight");
  await expect(current).toHaveText("Who Is the Undercover?");
  await expect(carousel.locator('[data-game="undercover"]')).toBeInViewport();

  await carousel.getByRole("button", { name: "Draw & Guess" }).click();
  await expect(current).toHaveText("Draw & Guess");

  // Phones swipe; the arrow buttons are for pointers.
  if (!isMobile) {
    await carousel.getByRole("button", { name: "Previous game" }).click();
    await expect(current).toHaveText("Who Is the Undercover?");
  }
  expect(app.errors).toEqual([]);
});
