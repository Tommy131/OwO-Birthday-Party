import { describe, expect, it } from "vitest";
import {
  addressAccessFor,
  type InvitationEntity,
} from "../../../server/features/invitations/domain/invitation.js";
import { startOfDayMs } from "../../../server/features/invitations/domain/partyTime.js";

const at = (iso: string) => new Date(startOfDayMs(iso)).toISOString();

describe("party day in Berlin time", () => {
  it("starts at local midnight, in winter and in summer", () => {
    expect(at("2026-12-05T19:00:00Z")).toBe("2026-12-04T23:00:00.000Z");
    expect(at("2026-07-10T20:00:00Z")).toBe("2026-07-09T22:00:00.000Z");
  });

  it("counts the late evening as the same day and handles the clock change", () => {
    // 23:30 Berlin on 5 December is still the 5th.
    expect(at("2026-12-05T22:30:00Z")).toBe("2026-12-04T23:00:00.000Z");
    // 29 March 2026: clocks go forward at 02:00, midnight itself is still winter time.
    expect(at("2026-03-29T10:00:00Z")).toBe("2026-03-28T23:00:00.000Z");
  });
});

describe("who may read the street address", () => {
  const invitation = { eventTimeUtc: "2026-12-05T19:00:00Z" } as InvitationEntity;
  const unlock = Date.parse("2026-12-04T23:00:00Z");
  const guest = { signedIn: true, isHost: false, attending: true };

  it("needs a sign-in, then a confirmed visit, then the party day", () => {
    const access = (viewer: typeof guest, now: number) => addressAccessFor(invitation, viewer, now);
    expect(access({ ...guest, signedIn: false }, unlock)).toBe("sign_in");
    expect(access({ ...guest, attending: false }, unlock)).toBe("confirm");
    expect(access(guest, unlock - 1)).toBe("wait");
    expect(access(guest, unlock)).toBe("visible");
    expect(access(guest, unlock + 86_400_000)).toBe("visible");
  });

  it("always shows the address to a host", () => {
    expect(addressAccessFor(invitation, { ...guest, isHost: true, attending: false }, 0)).toBe(
      "visible"
    );
  });
});
