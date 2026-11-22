// CR-123 (UI-15): one formatter, one locale, for every date and number the app shows.
import { describe, expect, it } from "vitest";
import {
  formatCount,
  formatDate,
  formatDateUtc,
  formatDay,
  formatShare,
  LOCALE,
} from "../src/lib/format.ts";

const AT = new Date(2026, 10, 5, 9, 42, 30).getTime();

describe("CR-123 the app's one formatter", () => {
  it("UI-15 writes dates the British way, like the app's copy", () => {
    expect(LOCALE).toBe("en-GB");
    expect(formatDay(AT)).toBe("5 Nov");
    expect(formatDate(AT)).toBe("5 Nov 2026");
    expect(formatDateUtc("2026-12-08T00:00:00Z")).toBe("8 Dec 2026");
  });

  it("UI-15 writes counts with separators and shares as percentages", () => {
    expect(formatCount(12000)).toBe("12,000");
    expect(formatShare(1, 8)).toBe("12.5%");
    expect(formatShare(3, 0)).toBe("0%");
  });
});
