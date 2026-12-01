import { describe, expect, it } from "vitest";
import {
  generateInvitationCode,
  isInvitationExpired,
  pickLocalizedText,
} from "../../../server/features/invitations/domain/invitation.js";

describe("FR-8 Invitation Domain Validation", () => {
  it("generates 8-char unambiguous URL-safe invitation codes", () => {
    const codeA = generateInvitationCode();
    const codeB = generateInvitationCode();
    expect(codeA).toMatch(/^[A-Z2-9]{8}$/);
    expect(codeB).toMatch(/^[A-Z2-9]{8}$/);
    expect(codeA).not.toBe(codeB);
  });

  it("evaluates invitation expiration deterministically", () => {
    const fixedNow = Date.parse("2026-12-01T12:00:00.000Z");
    expect(isInvitationExpired(null, fixedNow)).toBe(false);
    expect(isInvitationExpired("2026-12-02T00:00:00.000Z", fixedNow)).toBe(false);
    expect(isInvitationExpired("2026-11-30T23:59:59.000Z", fixedNow)).toBe(true);
    expect(isInvitationExpired("not-a-date", fixedNow)).toBe(true);
  });

  it("picks requested language with deterministic fallback", () => {
    const map = {
      de: "Geburtstag",
      en: "Birthday",
      "zh-CN": "生日",
      id: "Ulang Tahun",
    };
    expect(pickLocalizedText(map, "de")).toBe("Geburtstag");
    expect(pickLocalizedText(map, "id")).toBe("Ulang Tahun");
  });
});
