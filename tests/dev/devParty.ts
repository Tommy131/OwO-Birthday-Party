/**
 * Local playground: the real server and client on a throw-away in-memory database, with an
 * administrator and several guests already signed in, each in a browser window of their own.
 * Lives in the test tree on purpose: production has no way to sign in without OwO SSO.
 *
 *   npm run dev:party                 # host + 7 guests, 8 windows
 *   npm run dev:party -- --guests 5   # fewer guests
 *   npm run dev:party -- --windows 2  # only open two windows (the rest stay usable by cookie)
 *   npm run dev:party -- --no-windows # print cookies only
 */
import { chromium } from "@playwright/test";
import { createTestParty } from "../integration/support/testApp.js";

function option(name: string, fallback: number): number {
  const index = process.argv.indexOf(`--${name}`);
  const value = index >= 0 ? Number(process.argv[index + 1]) : NaN;
  return Number.isFinite(value) ? value : fallback;
}

const guestCount = option("guests", 7);
const port = option("port", 3100);
const party = await createTestParty({ guests: guestCount });
const baseUrl = await party.built.fastify.listen({ port, host: "127.0.0.1" });
await party.call(party.host, "POST", "/api/setup/complete", {
  firstUserOnlyAdmin: true,
  roomCreationPolicy: "admin_only",
});

const users = [party.host, ...party.guests];
console.log(`\nParty playground running at ${baseUrl}  (data is lost when you stop it)\n`);
for (const [index, user] of users.entries()) {
  console.log(`${index === 0 ? "Host " : "Guest"}  ${user.name.padEnd(10)} cookie  ${user.cookieName}=${user.cookieValue}`);
}
console.log("\nTo use a user in your own browser: DevTools → Application → Cookies, add the cookie above, then reload.");

let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null;
if (!process.argv.includes("--no-windows")) {
  browser = await chromium.launch({ headless: false });
  const windows = Math.min(users.length, option("windows", users.length));
  for (const user of users.slice(0, windows)) {
    // A separate context per person: own cookies, own storage, own socket.
    const context = await browser.newContext({
      baseURL: baseUrl,
      viewport: { width: 420, height: 800 },
      locale: "en-US",
    });
    await context.addCookies([{ name: user.cookieName, value: user.cookieValue, url: baseUrl }]);
    const page = await context.newPage();
    await page.goto("/");
    await page.evaluate((title) => (document.title = title), user.name);
  }
  console.log(`\nOpened ${windows} browser windows. Close them or press Ctrl+C here to stop.`);
}

const stop = async () => {
  await browser?.close().catch(() => {});
  await party.close();
  process.exit(0);
};
process.on("SIGINT", () => void stop());
process.on("SIGTERM", () => void stop());
browser?.on("disconnected", () => void stop());
