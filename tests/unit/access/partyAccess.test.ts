import { describe, expect, it } from "vitest";
import { evaluatePartyAccess, partyWindowFor } from "../../../server/features/access/domain/partyAccess.js";

const iso = (ms: number) => new Date(ms).toISOString();

describe("party window", () => {
  it("opens at midnight of the party day and closes at 04:00 the next morning (Berlin)", () => {
    const w = partyWindowFor("2026-12-05T19:00:00Z");
    expect(iso(w.opensMs)).toBe("2026-12-04T23:00:00.000Z");
    expect(iso(w.closesMs)).toBe("2026-12-06T03:00:00.000Z");
    const summer = partyWindowFor("2026-07-10T20:00:00Z");
    expect(iso(summer.opensMs)).toBe("2026-07-09T22:00:00.000Z");
    expect(iso(summer.closesMs)).toBe("2026-07-11T02:00:00.000Z");
  });

  it("still closes at 04:00 local time when the clocks change that night", () => {
    // Night of 28 to 29 March 2026: 02:00 becomes 03:00.
    const w = partyWindowFor("2026-03-28T20:00:00Z");
    expect(iso(w.opensMs)).toBe("2026-03-27T23:00:00.000Z");
    expect(iso(w.closesMs)).toBe("2026-03-29T02:00:00.000Z");
  });
});

describe("evaluatePartyAccess", () => {
  const party = "2026-12-05T19:00:00Z";
  const open = Date.parse("2026-12-04T23:00:00Z");
  const close = Date.parse("2026-12-06T03:00:00Z");

  it("is closed before, open during and closed after the window", () => {
    expect(evaluatePartyAccess([party], open - 1)).toMatchObject({
      open: false,
      opensAt: "2026-12-04T23:00:00.000Z",
      closesAt: "2026-12-06T03:00:00.000Z",
    });
    expect(evaluatePartyAccess([party], open).open).toBe(true);
    expect(evaluatePartyAccess([party], close - 1).open).toBe(true);
    expect(evaluatePartyAccess([party], close)).toMatchObject({ open: false, opensAt: null });
  });

  it("points at the next party when an earlier one is over", () => {
    const next = evaluatePartyAccess([party, "2027-01-20T19:00:00Z"], close + 1);
    expect(next).toMatchObject({ open: false, opensAt: "2027-01-19T23:00:00.000Z" });
  });

  it("limits nothing while no party is scheduled", () => {
    expect(evaluatePartyAccess([], 0)).toMatchObject({ configured: false, open: true });
  });
});
