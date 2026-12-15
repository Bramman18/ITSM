import { describe, expect, it } from "vitest";
import { countryOptions, isCountryCode, isTimeZone, timeZoneOptions } from "./reference";

describe("countries", () => {
  it("lists every ISO 3166-1 country once, by name", () => {
    const options = countryOptions();
    expect(options).toHaveLength(249);
    expect(new Set(options.map((o) => o.value)).size).toBe(249);
    expect(options.find((o) => o.value === "IN")?.label).toBe("India");
  });

  it("accepts only listed codes", () => {
    expect(isCountryCode("GB")).toBe(true);
    expect(isCountryCode("EU")).toBe(false);
    expect(isCountryCode("gb")).toBe(false);
  });
});

describe("time zones", () => {
  it("offers UTC first and current IANA names", () => {
    const zones = timeZoneOptions();
    expect(zones[0]).toBe("UTC");
    expect(zones).toContain("Asia/Kolkata");
    expect(zones).toContain("Europe/Kyiv");
    expect(zones).not.toContain("Asia/Calcutta");
    expect(new Set(zones).size).toBe(zones.length);
  });

  it("keeps a saved zone that is spelled the old way", () => {
    expect(timeZoneOptions("Asia/Calcutta")).toContain("Asia/Calcutta");
  });

  it("validates zones", () => {
    expect(isTimeZone("Asia/Kolkata")).toBe(true);
    expect(isTimeZone("Asia/Calcutta")).toBe(true);
    expect(isTimeZone("Mars/Olympus")).toBe(false);
    expect(isTimeZone("")).toBe(false);
  });
});
