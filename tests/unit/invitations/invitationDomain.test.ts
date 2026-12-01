import { describe, expect, it } from "vitest";
import { mockReverseOsmPlace } from "../../../src/core/demo/demoMode.js";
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

  it("never uses generic placeholder labels in offline reverse geo fallback", () => {
    const nearMunich = mockReverseOsmPlace(48.1355, 11.5725);
    expect(nearMunich.displayName).toContain("München");
    expect(nearMunich.shortLabel).not.toContain("地图选定聚会点");

    const remote = mockReverseOsmPlace(35.6812, 139.7671);
    expect(remote.displayName).toBe("35.68120, 139.76710");
    expect(remote.displayName).not.toContain("Pinned Party Spot");
  });
});
