import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LocalTtsPort } from "../../../server/features/ai-host/domain/ports.js";
import { createTestParty, type TestParty } from "../support/testApp.js";

describe("Cached narration routes", () => {
  let party: TestParty;
  let code: string;
  const spoken: string[] = [];

  const tts: LocalTtsPort = {
    voiceFor: (locale) => `test/${locale}`,
    checkHealth: async () => true,
    async synthesize(text, locale) {
      spoken.push(text);
      return {
        mode: "cosyvoice-audio",
        audioBase64: Buffer.from(`RIFF ${text}`).toString("base64"),
        fallbackText: text,
        locale,
      };
    },
  };

  beforeEach(async () => {
    spoken.length = 0;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "owo-voice-routes-"));
    party = await createTestParty({
      guests: 4,
      config: { databasePath: path.join(dir, "party.db") },
      deps: { ttsPort: tts },
    });
    code = await party.openRoom();
  });

  afterEach(async () => {
    await party.close();
  });

  const clips = (body: object, user = party.guests[0]!) =>
    party.call(user, "POST", "/api/voice/clips", body);

  it("reads a tutorial page the server wrote itself and serves the clip to members only", async () => {
    const res = await clips({ kind: "tutorial", game: "undercover", step: "goal", locale: "de" });
    expect(res.statusCode).toBe(200);
    const [segment] = res.json().data.segments;
    expect(segment.url).toMatch(/\.wav$/);
    expect(segment.text.length).toBeGreaterThan(10);

    const clip = await party.call(party.guests[1]!, "GET", segment.url);
    expect(clip.statusCode).toBe(200);
    expect(clip.headers["content-type"]).toBe("audio/wav");
    expect(clip.headers["cache-control"]).toContain("private");
    expect((await party.built.fastify.inject({ method: "GET", url: segment.url })).statusCode).toBe(
      401
    );
    expect((await party.call(party.host, "GET", "/api/voice/clips/nope.wav")).statusCode).toBe(404);
  });

  it("never synthesizes text a client sends", async () => {
    for (const body of [
      { text: "read me", locale: "en" },
      { kind: "tutorial", game: "undercover", step: "../x", locale: "en" },
      { kind: "tutorial", game: "undercover", step: "nothing", locale: "en" },
    ]) {
      expect((await clips(body)).statusCode).toBe(400);
    }
    expect(spoken).toHaveLength(0);
  });

  it("speaks a match from its public view in the listener's language", async () => {
    const url = `/api/rooms/${code}/game`;
    await party.call(party.host, "POST", `${url}/lobby`, { kind: "undercover" });
    for (const guest of party.guests) await party.call(guest, "POST", `${url}/seat`);
    const started = await party.call(party.host, "POST", `${url}/start`);
    const gameId = started.json().data.game.gameId as string;

    const res = await clips({ kind: "game", roomCode: code, gameId, locale: "zh-CN" });
    expect(res.json().data.segments).toHaveLength(1);
    expect(res.json().data.segments[0].url).not.toBeNull();
    // Nobody's secret word is ever part of what is read aloud.
    const words = (await party.call(party.guests[0]!, "GET", url)).json().data.game.play.myWord;
    expect(spoken.join(" ")).not.toContain(words["zh-CN"]);

    const outsider = party.addUser("Outsider");
    expect(
      (await clips({ kind: "game", roomCode: code, gameId, locale: "en" }, outsider)).statusCode
    ).toBeGreaterThanOrEqual(403);
  });

  it("lets only the host delete the clips", async () => {
    await clips({ kind: "tutorial", game: "undercover", step: "goal", locale: "en" });
    expect((await party.call(party.guests[0]!, "DELETE", "/api/voice/clips")).statusCode).toBe(403);
    const res = await party.call(party.host, "DELETE", "/api/voice/clips");
    expect(res.json().data).toEqual({ removed: 1 });
  });

  it("lets only the host prepare the clips", async () => {
    expect((await party.call(party.guests[0]!, "POST", "/api/voice/prewarm", {})).statusCode).toBe(
      403
    );
    const started = await party.call(party.host, "POST", "/api/voice/prewarm", {});
    expect(started.statusCode).toBe(202);
    expect(started.json().data.total).toBeGreaterThan(200);
  });

  it("reports how much is already prepared, and starts over after clearing", async () => {
    const status = async () =>
      (await party.call(party.host, "GET", "/api/voice/prewarm")).json().data;
    const before = await status();
    expect(before.ready).toBe(0);
    expect(before.expected).toBeGreaterThan(200);

    await party.call(party.host, "POST", "/api/voice/prewarm", {});
    await expect
      .poll(async () => (await status()).ready, { timeout: 20_000 })
      .toBe(before.expected);

    await party.call(party.host, "DELETE", "/api/voice/clips");
    expect((await status()).ready).toBe(0);
  }, 30_000);
});
