import { describe, expect, it } from "vitest";
import { timeIn, timeZoneName, timeZoneOptions } from "../src/lib/time-zones.ts";

const WORDS = { common: "Common", all: "All time zones" };
const WINTER = new Date("2026-12-23T12:00:00Z");
const find = (value: string, chosen = "") =>
  timeZoneOptions(chosen, WINTER, WORDS).find((option) => option.value === value);

describe("CR-174 time zones", () => {
  it("CR-174 names a zone by its city and country, under its current name", () => {
    expect(timeZoneName("Asia/Kolkata")).toBe("Kolkata, India");
    expect(timeZoneName("America/Argentina/Buenos_Aires")).toBe("Buenos Aires, Argentina");
    expect(timeZoneName("Asia/Singapore")).toBe("Singapore");
    expect(find("Asia/Calcutta")).toBeUndefined();
    expect(find("Asia/Kolkata")).toMatchObject({
      group: "Common",
      detail: "17:30 · GMT+5:30",
      keywords: ["GMT+5:30", "India Standard Time", "IST"],
    });
  });

  it("CR-174 offers every zone once, common ones first, and the chosen one even if unlisted", () => {
    const values = timeZoneOptions("", WINTER, WORDS).map((option) => option.value);
    expect(new Set(values).size).toBe(values.length);
    expect(values.length).toBeGreaterThan(300);
    expect(values[0]).toBe("America/Los_Angeles");
    expect(values).toContain("UTC");
    expect(find("US/Eastern")).toBeUndefined();
    expect(find("US/Eastern", "US/Eastern")?.detail).toBe("07:00 · GMT-5");
    // One this browser does not know still shows, without a time.
    expect(find("Mars/Base_One", "Mars/Base_One")).toEqual({
      value: "Mars/Base_One",
      label: "Base One",
      group: "All time zones",
    });
    expect(timeIn("Mars/Base_One", WINTER)).toBeNull();
  });
});
