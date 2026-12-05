import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { LocalTtsPort } from "../../server/features/ai-host/domain/ports.js";
import { expect, test } from "./support/fixtures.js";

const tts: LocalTtsPort = {
  voiceFor: (locale) => `test/${locale}`,
  checkHealth: async () => true,
  synthesize: async (text, locale) => ({
    mode: "cosyvoice-audio",
    audioBase64: Buffer.from(`RIFF ${text}`).toString("base64"),
    fallbackText: text,
    locale,
  }),
};

test.use({
  partyOptions: {
    // Only the folder matters: the clips are written next to the (in-memory) database.
    config: { databasePath: path.join(fs.mkdtempSync(path.join(os.tmpdir(), "owo-e2e-")), "p.db") },
    deps: { ttsPort: tts },
  },
});

// Both projects share the clip folder, and one of them clears it.
test("preparing voices stays off until the host clears them", async ({ app, isMobile }) => {
  test.skip(isMobile, "same behaviour on both layouts");
  const page = await app.openAs(app.party.host, { path: "/settings?tab=ai" });
  const prepare = page.getByRole("button", { name: "Prepare clips" });
  await prepare.click();
  await expect(page.getByText(/clips are ready/)).toBeVisible({ timeout: 30_000 });
  await expect(prepare).toBeDisabled();
  await page.reload();
  await expect(page.getByText(/clips are ready/)).toBeVisible();
  await expect(prepare).toBeDisabled();

  await page.getByRole("button", { name: "Delete all clips" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete all clips" }).click();
  await expect(prepare).toBeEnabled();
});

test("the host saves a Spotify app and the secret is not shown again", async ({ app }) => {
  const page = await app.openAs(app.party.host, { path: "/settings?tab=spotify" });
  await page.getByLabel("Client ID").fill("abcdef0123456789");
  await page.getByLabel("Client secret").fill("fedcba9876543210");
  await page.getByRole("button", { name: "Save app" }).click();
  await expect(page.getByText("Spotify app updated.")).toBeVisible();
  await expect(page.getByLabel("Client secret")).toHaveValue("");
  await expect(page.getByRole("link", { name: "Connect Spotify" })).toBeVisible();
  await page.getByRole("button", { name: "Remove saved values" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove saved values" }).click();
  await expect(page.getByText("No Spotify app is set up yet.")).toBeVisible();
});
