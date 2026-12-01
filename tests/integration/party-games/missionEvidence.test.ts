import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GameEnvelope, MissionsView } from "../../../src/domain/gameViews.js";
import { createTestParty, type TestParty, type TestUser } from "../support/testApp.js";

const PNG =
  "data:image/png;base64," +
  Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  ]).toString("base64");

describe("Icebreaker goals are completed by the server from evidence", () => {
  let party: TestParty;
  let code: string;
  let uploadDir: string;

  beforeEach(async () => {
    uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), "owo-mission-photos-"));
    party = await createTestParty({ guests: 3, config: { mediaUploadDir: uploadDir } });
    code = await party.openRoom();
  });

  afterEach(async () => {
    await party.close();
    fs.rmSync(uploadDir, { recursive: true, force: true });
  });

  const url = (suffix = "") => `/api/rooms/${code}/game${suffix}`;
  const sideView = async (user: TestUser): Promise<MissionsView> => {
    const env = (await party.call(user, "GET", url())).json().data as GameEnvelope;
    if (env.side?.play?.kind !== "missions") throw new Error("no missions running");
    return env.side.play;
  };
  const upload = (user: TestUser, participantUserIds: string[]) =>
    party.call(user, "POST", `/api/rooms/${code}/photos`, {
      imageBase64: PNG,
      captionText: "Cake",
      wishOriginal: "Happy Birthday",
      naturalWidth: 600,
      naturalHeight: 450,
      participantUserIds,
    });
  const act = (user: TestUser, action: Record<string, unknown>) =>
    party.call(user, "POST", url("/actions"), { seq: 1, action });

  async function startMissions(): Promise<void> {
    await party.call(party.host, "POST", url("/lobby"), { kind: "missions" });
    for (const g of party.guests) {
      expect((await party.call(g, "POST", url("/seat?slot=side"))).statusCode).toBe(200);
    }
    expect((await party.call(party.host, "POST", url("/start?slot=side"))).statusCode).toBe(200);
  }

  it("completes the photo goal once uploads tag every seated player", async () => {
    await startMissions();
    const [a, b, c] = party.guests as [TestUser, TestUser, TestUser];
    const cover = (await sideView(a)).missions.find((m) => m.kind === "photo_cover")!;

    expect((await upload(a, [b.userId])).statusCode).toBe(201);
    let play = await sideView(a);
    expect(play.completedIds).not.toContain(cover.id);
    expect(play.goals[cover.id]!.covered.sort()).toEqual([a.userId, b.userId].sort());

    expect((await upload(c, [])).statusCode).toBe(201);
    play = await sideView(a);
    expect(play.completedIds).toContain(cover.id);
    expect(play.leaderboard.every((e) => e.score >= cover.points)).toBe(true);
  });

  it("refuses tags of people who are not in the room", async () => {
    const res = await upload(party.guests[0]!, ["not-a-member"]);
    expect(res.statusCode).toBe(400);
    expect(res.json().error.messageKey).toBe("photoWall.invalidParticipants");
  });

  it("has no player action that completes a goal directly", async () => {
    await startMissions();
    const a = party.guests[0]!;
    const play = await sideView(a);
    for (const mission of play.missions) {
      const res = await act(a, { type: "mission_submit", missionId: mission.id });
      expect(res.statusCode).toBe(400);
    }
    const afterwards = await sideView(a);
    expect(afterwards.completedIds).toEqual([]);
  });

  it("turns accepted words into a shared sentence and rejects bad ones", async () => {
    await startMissions();
    const word = (await sideView(party.guests[0]!)).missions.find((m) => m.kind === "text_word")!;
    const send = (user: TestUser, text: string) =>
      act(user, { type: "mission_text", missionId: word.id, text });

    expect((await send(party.guests[0]!, "two words")).statusCode).toBe(400);
    expect((await send(party.guests[0]!, "happy")).statusCode).toBe(200);
    expect((await send(party.guests[1]!, "HAPPY")).statusCode).toBe(409);
    expect((await send(party.guests[1]!, "birthday")).statusCode).toBe(200);
    expect((await send(party.guests[2]!, "Tommy")).statusCode).toBe(200);

    const play = await sideView(party.guests[0]!);
    expect(play.completedIds).toContain(word.id);
    expect(play.goals[word.id]!.texts.map((t) => t.text)).toEqual(["happy", "birthday", "Tommy"]);
  });

  it("unblocks a goal when the missing player leaves the room", async () => {
    await startMissions();
    const [a, b, c] = party.guests as [TestUser, TestUser, TestUser];
    const word = (await sideView(a)).missions.find((m) => m.kind === "text_word")!;
    for (const [user, text] of [[a, "happy"], [b, "birthday"]] as const) {
      await act(user, { type: "mission_text", missionId: word.id, text });
    }
    expect((await sideView(a)).completedIds).not.toContain(word.id);

    const removed = await party.call(party.host, "DELETE", `/api/rooms/${code}/members/${c.userId}`);
    expect(removed.statusCode).toBe(200);
    expect((await sideView(a)).completedIds).toContain(word.id);
  });
});
