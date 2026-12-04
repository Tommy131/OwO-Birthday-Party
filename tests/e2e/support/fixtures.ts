/**
 * Boots the production server build (real API, WebSocket and static client) on an in-memory
 * database and signs browsers in with test sessions. Nothing here ships with the app.
 */
import { deflateSync } from "node:zlib";
import { test as base, expect, type BrowserContext, type Page } from "@playwright/test";
import { createTestParty, type TestParty, type TestUser } from "../../integration/support/testApp.js";

export interface OpenOptions {
  path?: string;
  viewport?: { width: number; height: number };
  colorScheme?: "light" | "dark";
  reducedMotion?: "reduce" | "no-preference";
}

export interface App {
  party: TestParty;
  baseUrl: string;
  /** A separate browser (own cookies and storage) for one person. */
  openAs(user: TestUser | null, options?: OpenOptions): Promise<Page>;
  /** Console errors and uncaught exceptions of every opened page. */
  errors: string[];
}

/** Extra server settings and stand-ins for one spec file (`test.use({ partyOptions })`). */
export type PartyOptions = Pick<NonNullable<Parameters<typeof createTestParty>[0]>, "config" | "deps">;

export const test = base.extend<{ app: App; partyOptions: PartyOptions }>({
  partyOptions: [{}, { option: true }],
  app: async ({ browser, viewport, isMobile, hasTouch, userAgent, partyOptions }, use) => {
    const party = await createTestParty({
      guests: 6,
      ...(partyOptions.config ? { config: partyOptions.config } : {}),
      // Speakers normally wait ten seconds before ending a turn; the tests should not.
      deps: {
        gameEnv: () => ({ rng: Math.random, now: Date.now(), minSpeechMs: 0 }),
        ...partyOptions.deps,
      },
    });
    const baseUrl = await party.built.fastify.listen({ port: 0, host: "127.0.0.1" });
    await party.call(party.host, "POST", "/api/setup/complete", {
      firstUserOnlyAdmin: true,
      roomCreationPolicy: "admin_only",
    });
    await party.call(party.host, "PATCH", "/api/auth/me/locale", { locale: "en" });

    const contexts: BrowserContext[] = [];
    const errors: string[] = [];
    await use({
      party,
      baseUrl,
      errors,
      async openAs(user, options = {}) {
        const context = await browser.newContext({
          baseURL: baseUrl,
          viewport: options.viewport ?? viewport,
          isMobile,
          hasTouch,
          ...(userAgent ? { userAgent } : {}),
          locale: "en-US",
          colorScheme: options.colorScheme ?? "light",
          reducedMotion: options.reducedMotion ?? "reduce",
        });
        contexts.push(context);
        if (user) {
          await context.addCookies([
            { name: user.cookieName, value: user.cookieValue, url: baseUrl },
          ]);
        }
        const page = await context.newPage();
        page.on("pageerror", (error) => errors.push(error.message));
        page.on("console", (message) => {
          if (message.type() === "error") errors.push(message.text());
        });
        await page.goto(options.path ?? "/");
        return page;
      },
    });
    await Promise.all(contexts.map((c) => c.close()));
    await party.close();
  },
});

export { expect };

export async function openModule(page: Page, name: string): Promise<void> {
  // The one-screen match covers the navigation; leave it first, as a player would.
  const table = page.locator(".game-table");
  if (await table.count()) {
    await table.getByRole("button", { name: "Leave the table view" }).click();
  }
  const nav = page.locator("nav");
  const target = nav.getByRole("button", { name, exact: true });
  // On phones the less-used pages sit behind the "More" button.
  if (!(await target.count())) {
    await nav.getByRole("button", { name: "More", exact: true }).click();
  }
  await target.click();
}

/** On phones the player rests as a tab at the screen edge; bring it out as a guest would. */
export async function showMusicDock(page: Page): Promise<void> {
  const bar = page.locator(".music-dock__bar");
  const tab = page.locator(".music-dock__peek");
  await expect(page.locator(".music-dock__bar:visible, .music-dock__peek:visible")).toBeVisible();
  if (await tab.isVisible()) await tab.click();
  await expect(bar).toBeVisible();
}

/** The host creates the party room through the UI and returns its code. */
export async function createRoom(host: Page, name = "Birthday Night"): Promise<string> {
  await host.getByLabel("Room name").fill(name);
  await host.getByRole("button", { name: "Open New Party Room" }).last().click();
  const code = host.locator(".party-card--highlight .party-muted.party-mono");
  await expect(code).toHaveText(/^[A-Z0-9]{6}$/);
  return (await code.textContent())!;
}

export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

/** A real, decodable PNG of any size, such as a 4032×3024 phone photo. */
export function makePng(width: number, height: number): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.writeUInt8(8, 8); // bit depth
  header.writeUInt8(2, 9); // truecolour
  const row = Buffer.alloc(1 + width * 3, 0x9a);
  row[0] = 0; // no filter
  const pixels = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(pixels, { level: 1 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
