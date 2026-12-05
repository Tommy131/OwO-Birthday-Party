import { createRoom, expect, openModule, test, type App } from "./support/fixtures.js";

async function scheduleParty(app: App, inDays: number): Promise<void> {
  const res = await app.party.call(app.party.host, "POST", "/api/invitations", {
    eventTitle: { en: "T", "zh-CN": "T", de: "T", id: "T" },
    eventTimeUtc: new Date(Date.now() + inDays * 86_400_000).toISOString(),
    location: "x",
    locationCity: "Ingolstadt",
  });
  expect(res.statusCode).toBe(201);
}

test.describe("Party hours and the living-room screen", () => {
  test("guests find the wall and the games shut before the party day, the host does not", async ({ app }) => {
    const host = await app.openAs(app.party.host);
    await createRoom(host);
    await scheduleParty(app, 3);
    const guest = await app.openAs(app.party.guests[0]!);

    await expect(guest.getByRole("navigation").getByRole("button", { name: "TV Stage" })).toHaveCount(0);
    await openModule(guest, "Polaroid Wall");
    await expect(guest.getByRole("heading", { name: /Not open yet/ })).toBeVisible();
    await expect(guest.getByText(/Open from .* until/)).toBeVisible();
    await openModule(guest, "Party Games");
    await expect(guest.getByRole("heading", { name: /Not open yet/ })).toBeVisible();
    await guest.goto("/tv");
    await expect(guest.getByRole("heading", { name: /Living-room screen/ })).toBeVisible();

    await host.reload();
    await openModule(host, "Polaroid Wall");
    await expect(host.getByRole("heading", { name: "Polaroid Memory Wall" })).toBeVisible();
    await openModule(host, "TV Stage");
    await expect(host.getByRole("button", { name: "Presentation mode" })).toBeVisible();
    expect(app.errors.filter((e) => !/403/.test(e))).toEqual([]);
  });

  test("everything opens on the party day, and the host can name who runs the screen", async ({ app }) => {
    const host = await app.openAs(app.party.host);
    await createRoom(host);
    await scheduleParty(app, 0);
    const guest = await app.openAs(app.party.guests[0]!);

    await openModule(guest, "Polaroid Wall");
    await expect(guest.getByRole("heading", { name: "Polaroid Memory Wall" })).toBeVisible();
    await expect(guest.getByRole("navigation").getByRole("button", { name: "TV Stage" })).toHaveCount(0);

    await openModule(host, "Platform Settings");
    await host.getByRole("tab", { name: "Big screen" }).click();
    await host.getByRole("checkbox", { name: /Friend 1/ }).check();
    await host.getByRole("button", { name: "Save", exact: true }).last().click();
    await expect(host.getByText("Saved.")).toBeVisible();

    await guest.reload();
    // The TV Stage entry now exists (on phones it sits behind "More"); openModule fails if it does not.
    await openModule(guest, "TV Stage");
    await expect(guest.getByRole("button", { name: "Presentation mode" })).toBeVisible();
  });
});
