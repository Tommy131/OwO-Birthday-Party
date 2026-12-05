import AxeBuilder from "@axe-core/playwright";
import { expect, expectNoHorizontalOverflow, test, type App } from "./support/fixtures.js";

const TITLES = {
  en: "Mia turns 30",
  "zh-CN": "米娅三十岁生日",
  de: "Mia wird 30",
  id: "Ulang tahun Mia ke-30",
};

/** `inDays` 0 is today, when confirmed guests may already read the address. */
async function createInvitation(app: App, inDays = 3): Promise<string> {
  const response = await app.party.call(app.party.host, "POST", "/api/invitations", {
    eventTitle: TITLES,
    eventTimeUtc: new Date(Date.now() + inDays * 86_400_000).toISOString(),
    location: "Esplanade 10, 2nd floor",
    locationCity: "Ingolstadt",
    welcomeMessage: TITLES,
  });
  expect(response.statusCode).toBe(201);
  return response.json<{ data: { invitation: { code: string } } }>().data.invitation.code;
}

test("a visitor without an account sees the city, never the address", async ({ app }) => {
  const code = await createInvitation(app);
  const responses: string[] = [];
  const page = await app.openAs(null, { path: "/" });
  page.on("response", (response) => {
    if (response.url().includes(`/api/invitations/${code}`)) {
      void response.text().then((body) => responses.push(body));
    }
  });
  await page.goto(`/invite/${code}`);

  await expect(page.getByRole("heading", { level: 1, name: TITLES.en })).toBeVisible();
  await expect(page.getByText("Ingolstadt", { exact: true })).toBeVisible();
  await expect(page.getByText(/confirm you're coming to see the full address/i)).toBeVisible();
  await expect(page.getByText("Esplanade")).toHaveCount(0);
  await expect.poll(() => responses.length).toBeGreaterThan(0);
  expect(responses.join("")).not.toContain("Esplanade");

  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations).toEqual([]);
  await expectNoHorizontalOverflow(page);
});

test("accepting shows the countdown card; the address waits for the party day", async ({ app }) => {
  const code = await createInvitation(app);
  const guest = app.party.guests[0]!;
  const page = await app.openAs(guest, { path: `/invite/${code}` });

  // Signed in is not enough: the guest has to say they are coming first.
  await expect(page.getByText("Confirm below that you are coming")).toBeVisible();
  await expect(page.getByText("Esplanade")).toHaveCount(0);
  await expect(page.locator(".celebrate-card")).toHaveCount(0);

  await page.getByText("I will be there!").click();
  await page.getByRole("button", { name: "Send reply" }).click();

  // Days before the party the address still waits for its day.
  await expect(page.getByText(/The full address appears on/)).toBeVisible();
  await expect(page.getByText("Esplanade")).toHaveCount(0);

  const card = page.locator(".celebrate-card");
  await expect(card).toBeVisible();
  await expect(card.getByRole("timer")).toHaveAccessibleName(/The party starts in: [23] Days/);

  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations).toEqual([]);
  await expectNoHorizontalOverflow(page);

  // The host's cake time takes over once the party has a countdown.
  await app.party.call(app.party.host, "PUT", "/api/countdown", {
    cakeTimeUtc: new Date(Date.now() + 10 * 60_000).toISOString(),
  });
  await page.reload();
  await expect(card).toContainText("Cake cutting:");

  await card.getByRole("button", { name: "Enter the party room" }).click();
  await expect(page).toHaveURL(`${app.baseUrl}/`);
  expect(app.errors).toEqual([]);
});

test("the letter arrives sealed, opens step by step and is shown once", async ({ app }) => {
  const code = await createInvitation(app);
  const page = await app.openAs(null, {
    path: `/invite/${code}`,
    reducedMotion: "no-preference",
  });

  const letter = page.getByRole("dialog", { name: "Your invitation letter" });
  await expect(letter).toHaveClass(/letter-intro--sealed/);
  await letter.getByRole("button", { name: "Open the letter" }).click();
  await expect(letter).toHaveClass(/letter-intro--unfolding/, { timeout: 10_000 });
  await expect(letter.locator(".unfold__title")).toBeVisible();
  // Balloons, streamers and confetti start as the letter comes out, then clear away.
  const effects = page.getByTestId("party-effects");
  await expect(effects).toBeVisible();
  await expect(effects.locator(".fx-balloon")).not.toHaveCount(0);
  await expect(effects.locator(".fx-streamer")).not.toHaveCount(0);
  await expect(effects.locator(".fx-confetti")).not.toHaveCount(0);
  await expect(letter).toHaveCount(0, { timeout: 10_000 });
  await expect(page.getByRole("heading", { level: 1, name: TITLES.en })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: TITLES.en })).toBeVisible();
  await expect(letter).toHaveCount(0);

  await page.getByRole("button", { name: "Open the letter again" }).click();
  await expect(letter).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(letter).toHaveCount(0);
  expect(app.errors).toEqual([]);
});

test("with reduced motion the invitation opens directly", async ({ app }) => {
  const code = await createInvitation(app);
  const page = await app.openAs(null, { path: `/invite/${code}` });

  await expect(page.getByRole("heading", { level: 1, name: TITLES.en })).toBeVisible();
  await expect(page.locator(".letter-intro")).toHaveCount(0);
  await expect(page.getByTestId("party-effects")).toHaveCount(0);
});

test("on the party day a confirmed guest reads the full address", async ({ app }) => {
  const code = await createInvitation(app, 0);
  const page = await app.openAs(app.party.guests[0]!, { path: `/invite/${code}` });
  await expect(page.getByText("Esplanade")).toHaveCount(0);

  await page.getByText("I will be there!").click();
  await page.getByRole("button", { name: "Send reply" }).click();
  await expect(page.getByText("Esplanade 10, 2nd floor", { exact: true })).toBeVisible();
});
