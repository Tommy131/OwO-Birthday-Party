import { describe, expect, it } from "vitest";
import { formatAddress } from "../../../server/features/invitations/domain/addressFormat.js";

const ingolstadt = {
  road: "Esplanade",
  houseNumber: "10",
  postcode: "85049",
  city: "Ingolstadt",
  state: "Bayern",
  countryCode: "de",
};

describe("formatAddress", () => {
  it("writes a German address street first, then postcode and city, then the state", () => {
    expect(formatAddress({ ...ingolstadt, country: "Deutschland" }, "de")).toBe(
      "Esplanade 10, 85049 Ingolstadt, Bayern"
    );
  });

  it("names the country once for readers of another language", () => {
    expect(formatAddress({ ...ingolstadt, state: "巴伐利亚州", country: "德国" }, "en")).toBe(
      "Esplanade 10, 85049 Ingolstadt, 巴伐利亚州, 德国"
    );
    expect(formatAddress({ ...ingolstadt, country: "Germany" }, "zh-CN")).toBe(
      "Esplanade 10, 85049 Ingolstadt, Bayern, Germany"
    );
  });

  it("does not repeat a city that is its own state", () => {
    expect(
      formatAddress(
        { road: "Unter den Linden", houseNumber: "1", postcode: "10117", city: "Berlin", state: "Berlin", countryCode: "de", country: "Deutschland" },
        "de"
      )
    ).toBe("Unter den Linden 1, 10117 Berlin");
  });

  it("puts the number first where that is the custom", () => {
    expect(
      formatAddress(
        { road: "Main Street", houseNumber: "12", city: "Springfield", state: "IL", postcode: "62701", countryCode: "us", country: "United States" },
        "en"
      )
    ).toBe("12 Main Street, Springfield, IL 62701, United States");
  });

  it("keeps a venue name but not a name that is just the street", () => {
    expect(formatAddress({ ...ingolstadt, name: "Café Central", country: "Deutschland" }, "de")).toBe(
      "Café Central, Esplanade 10, 85049 Ingolstadt, Bayern"
    );
    expect(formatAddress({ ...ingolstadt, name: "Esplanade", country: "Deutschland" }, "de")).toBe(
      "Esplanade 10, 85049 Ingolstadt, Bayern"
    );
  });
});
