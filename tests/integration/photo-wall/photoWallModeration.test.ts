import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CosyVoiceAdapter } from "../../../server/features/ai-host/infrastructure/cosyVoiceAdapter.js";
import type { LocalAnalystPort } from "../../../server/features/ai-host/domain/ports.js";
import { loadConfig } from "../../../server/framework/config.js";
import { createLogger } from "../../../server/framework/logger.js";
import { createTestParty, type TestParty, type TestUser } from "../support/testApp.js";

const PNG = `data:image/png;base64,${Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]).toString("base64")}`;

const translator: LocalAnalystPort = {
  checkHealth: async () => true,
  narrateProgress: async (s) => ({ text: "-", source: "template-fallback", locale: s.locale }),
  translateText: async (text, _source, targets) =>
    targets.includes("de") ? { de: `DE:${text}` } : {},
};

describe("Photo wall: real phone photos, honest translations, moderation", () => {
  let party: TestParty;
  let code: string;

  beforeEach(async () => {
    const logger = createLogger("test-tts");
    party = await createTestParty({
      guests: 2,
      deps: {
        analystPort: translator,
        ttsPort: new CosyVoiceAdapter(loadConfig({}, logger, {}), logger),
      },
    });
    code = await party.openRoom();
  });

  afterEach(async () => {
    await party.close();
  });

  const upload = (user: TestUser, width = 4032, height = 3024) =>
    party.call(user, "POST", `/api/rooms/${code}/photos`, {
      imageBase64: PNG,
      captionText: "Cake",
      wishOriginal: "Selamat!",
      naturalWidth: width,
      naturalHeight: height,
    });
  const list = async () =>
    (await party.call(party.host, "GET", `/api/rooms/${code}/photos`)).json().data.photos as Array<{
      id: string;
      wishTranslations: Record<string, string>;
      x: number;
      y: number;
    }>;

  it.each([
    [4032, 3024],
    [8000, 6000],
    [64, 48],
  ])("accepts a %i×%i picture", async (width, height) => {
    expect((await upload(party.guests[0]!, width, height)).statusCode).toBe(201);
  });

  it("stores only translations that really exist", async () => {
    const created = await upload(party.guests[0]!);
    expect(created.json().data.photo.wishTranslations).toEqual({ en: "Selamat!" });
    await new Promise((r) => setTimeout(r, 20));
    expect((await list())[0]!.wishTranslations).toEqual({ en: "Selamat!", de: "DE:Selamat!" });
  });

  it("lets the author or the host delete a photo", async () => {
    const [author, other] = party.guests as [TestUser, TestUser];
    const id = (await upload(author)).json().data.photo.id as string;
    const url = `/api/rooms/${code}/photos/${id}`;
    expect((await party.call(other, "DELETE", url)).statusCode).toBe(403);
    expect((await party.call(author, "DELETE", url)).statusCode).toBe(200);
    expect(await list()).toEqual([]);
    const second = (await upload(author)).json().data.photo.id as string;
    expect(
      (await party.call(party.host, "DELETE", `/api/rooms/${code}/photos/${second}`)).statusCode
    ).toBe(200);
  });

  it("limits the wall layout and danmu removal to the host", async () => {
    const id = (await upload(party.guests[0]!)).json().data.photo.id as string;
    const layout = { positions: [{ photoId: id, x: 900, y: 2400 }] };
    const arrangeUrl = `/api/rooms/${code}/photos/arrange`;
    expect((await party.call(party.guests[0]!, "POST", arrangeUrl, layout)).statusCode).toBe(403);
    expect((await party.call(party.host, "POST", arrangeUrl, layout)).statusCode).toBe(200);
    expect((await list())[0]).toMatchObject({ x: 900, y: 2400 });

    const danmu = await party.call(party.guests[0]!, "POST", `/api/rooms/${code}/danmu`, {
      text: "hi",
    });
    const danmuUrl = `/api/rooms/${code}/danmu/${danmu.json().data.danmu.id as string}`;
    expect((await party.call(party.guests[0]!, "DELETE", danmuUrl)).statusCode).toBe(403);
    expect((await party.call(party.host, "DELETE", danmuUrl)).statusCode).toBe(200);
  });

  it("rate limits uploads per person", async () => {
    for (let i = 0; i < 12; i += 1) {
      expect((await upload(party.guests[0]!)).statusCode).toBe(201);
    }
    const limited = await upload(party.guests[0]!);
    expect(limited.statusCode).toBe(429);
    expect(limited.json().error.messageKey).toBe("common.rateLimited");
    expect((await upload(party.guests[1]!)).statusCode).toBe(201);
  });
});
