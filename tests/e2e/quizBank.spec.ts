import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./support/fixtures.js";

const serious = async (page: Page) =>
  (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical"
  );

/** Elements that stick out of their card; the shell clips, so page width alone proves nothing. */
const spills = (page: Page) =>
  page.locator('[role="tabpanel"]:not([hidden]) .party-card *').evaluateAll(
    (nodes) =>
      nodes.filter((node) => {
        const card = node.closest(".party-card")!.getBoundingClientRect();
        const box = node.getBoundingClientRect();
        return box.width > 1 && box.right > card.right + 1;
      }).length
  );

test("the host writes a multiple-choice question and a guest cannot see the bank", async ({
  app,
}, testInfo) => {
  const { party } = app;
  const host = await app.openAs(party.host, { path: "/settings?tab=quiz" });
  const panel = host.getByRole("tabpanel", { name: "Quiz" });
  await expect(panel.getByText("No questions of your own yet")).toBeVisible();

  await panel.getByRole("button", { name: "Add question" }).click();
  await expect(panel.getByRole("heading", { name: "New question" })).toBeFocused();
  await panel.getByRole("radio", { name: /^Multiple choice/ }).check();
  await panel.getByLabel("Question", { exact: true }).fill("Which of these are cakes? " + "x".repeat(120));
  for (const [index, text] of ["Sponge", "Brick", "Cheesecake", "y".repeat(90)].entries()) {
    await panel.getByRole("textbox", { name: `Option ${index + 1}` }).fill(text);
  }
  await expect(panel.getByRole("button", { name: "Save question" })).toBeDisabled();
  await panel.getByRole("checkbox", { name: "Mark option 1 as correct" }).check();
  await panel.getByRole("checkbox", { name: "Mark option 3 as correct" }).check();
  expect(await spills(host)).toBe(0);
  expect(await serious(host)).toEqual([]);
  await host.screenshot({ path: testInfo.outputPath("quiz-form.png"), fullPage: true });

  await panel.getByRole("button", { name: "Save question" }).click();
  await expect(panel.getByRole("status")).toHaveText("Question saved.");
  await expect(panel.getByText("Answer: Sponge · Cheesecake")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Add question" })).toBeFocused();
  expect(await spills(host)).toBe(0);

  const dark = await app.openAs(party.host, { path: "/settings?tab=quiz", colorScheme: "dark" });
  await expect(dark.getByText("Answer: Sponge · Cheesecake")).toBeVisible();
  expect(await serious(dark)).toEqual([]);
  await dark.screenshot({ path: testInfo.outputPath("quiz-list-dark.png"), fullPage: true });

  const narrow = await app.openAs(party.host, {
    path: "/settings?tab=quiz",
    viewport: { width: 320, height: 640 },
  });
  await narrow.getByRole("button", { name: "Edit" }).click();
  await expect(narrow.getByRole("heading", { name: "Edit question" })).toBeVisible();
  expect(await spills(narrow)).toBe(0);
  await narrow.screenshot({ path: testInfo.outputPath("quiz-320.png"), fullPage: true });

  const guest = party.guests[0]!;
  expect((await party.call(guest, "GET", "/api/quiz/questions")).statusCode).toBe(403);

  // The question is playable: pick two options, then send them together.
  const code = await party.openRoom([guest]);
  const base = `/api/rooms/${code}/game`;
  await party.call(party.host, "POST", `${base}/lobby`, { kind: "trivia" });
  await party.call(guest, "POST", `${base}/seat`, {});
  await party.call(party.host, "POST", `${base}/start`, {});
  const player = await app.openAs(guest, { path: "/games" });
  const send = player.getByRole("button", { name: "Submit answer" });
  await expect(send).toBeVisible();
  await expect(send).toBeDisabled();
  await player.getByRole("button", { name: "Sponge" }).click();
  await player.getByRole("button", { name: "Cheesecake" }).click();
  await player.screenshot({ path: testInfo.outputPath("quiz-answer.png") });
  const spilled = await player.locator(".quiz-board *").evaluateAll((nodes) => {
    const right = document.querySelector(".quiz-board")!.getBoundingClientRect().right;
    return nodes.filter((node) => node.getBoundingClientRect().right > right + 1).length;
  });
  expect(spilled).toBe(0);
  await send.click();
  await expect(player.getByText("Correct!").or(player.getByText("1 of 1"))).toBeVisible();
  await player.screenshot({ path: testInfo.outputPath("quiz-reveal.png"), fullPage: true });

  expect(app.errors.filter((e) => !e.includes("403"))).toEqual([]);
});
