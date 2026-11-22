// T-039: the send window in the prospect's time zone (AC-F032-1), as pure
// functions of epoch milliseconds.
import { SEND_WINDOW_DAYS, SEND_WINDOW_END, SEND_WINDOW_START } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { isTimeZone, nextWindowOpening, type SendWindow } from "./window.ts";

const WINDOW: SendWindow = {
  days: SEND_WINDOW_DAYS,
  start: SEND_WINDOW_START,
  end: SEND_WINDOW_END,
};
const at = (iso: string) => Date.parse(iso);

describe("the send window", () => {
  it("AC-F032-1 opens at the window's start on a working day in the prospect's time zone", () => {
    // Monday 06:00 UTC is 01:00 in New York (UTC-5 in January): wait until 08:00 there.
    expect(nextWindowOpening(at("2100-01-04T06:00:00Z"), "America/New_York", WINDOW)).toBe(
      at("2100-01-04T13:00:00Z"),
    );
    // Inside the window: now.
    expect(nextWindowOpening(at("2100-01-04T14:15:00Z"), "America/New_York", WINDOW)).toBe(
      at("2100-01-04T14:15:00Z"),
    );
    // Berlin is UTC+1 in winter and UTC+2 in summer.
    expect(nextWindowOpening(at("2100-01-04T05:00:00Z"), "Europe/Berlin", WINDOW)).toBe(
      at("2100-01-04T07:00:00Z"),
    );
    expect(nextWindowOpening(at("2100-07-05T05:00:00Z"), "Europe/Berlin", WINDOW)).toBe(
      at("2100-07-05T06:00:00Z"),
    );
  });

  it("AC-F032-1 after the window closes, or at the weekend, waits for the next working day", () => {
    // Friday 17:30 in Tokyo is closed: Monday 08:00 Tokyo (Sunday 23:00 UTC).
    expect(nextWindowOpening(at("2100-01-08T08:30:00Z"), "Asia/Tokyo", WINDOW)).toBe(
      at("2100-01-10T23:00:00Z"),
    );
    // Saturday in UTC: Monday 08:00.
    expect(nextWindowOpening(at("2100-01-09T10:00:00Z"), "UTC", WINDOW)).toBe(
      at("2100-01-11T08:00:00Z"),
    );
    // The end is exclusive: 17:30 is closed.
    expect(nextWindowOpening(at("2100-01-04T17:30:00Z"), "UTC", WINDOW)).toBe(
      at("2100-01-05T08:00:00Z"),
    );
  });

  it("AC-F032-1 follows a workspace's own days and hours; a window that never opens answers null", () => {
    const weekend: SendWindow = { days: ["sat", "sun"], start: "10:00", end: "12:00" };
    expect(nextWindowOpening(at("2100-01-04T09:00:00Z"), "UTC", weekend)).toBe(
      at("2100-01-09T10:00:00Z"),
    );
    expect(
      nextWindowOpening(at("2100-01-04T09:00:00Z"), "UTC", { ...weekend, days: [] }),
    ).toBeNull();
    expect(
      nextWindowOpening(at("2100-01-04T09:00:00Z"), "UTC", { ...weekend, end: "09:00" }),
    ).toBeNull();
  });

  it("knows IANA time zones and refuses anything else", () => {
    expect(isTimeZone("Europe/Berlin")).toBe(true);
    expect(isTimeZone("UTC")).toBe(true);
    expect(isTimeZone("Mars/Olympus")).toBe(false);
  });
});
