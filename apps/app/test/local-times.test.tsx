// CR-238: whose clock a time follows. The reader is in India: times are in
// their zone, "ago" counts their own days, a recipient's time is said when
// it differs, and a day counted in UTC says when it starts for them.
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Age } from "../src/components/time-zone/age.tsx";
import { CountedDayNote, OwnTimeNote } from "../src/components/time-zone/own-time.tsx";
import { momentForBoth } from "../src/components/time-zone/their-time.ts";
import { formatAge, formatAgeOrDate, formatMomentAge } from "../src/lib/format.ts";
import { installNetwork, readyRoutes } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { scheduledPerson, scheduleRoutes } from "./fixtures/schedule.ts";
import { resetSdk } from "./fixtures/sdk.ts";

// Before anything formats a time: each formatter keeps the zone it was made in.
vi.hoisted(() => {
  vi.stubEnv("TZ", "Asia/Kolkata");
});
vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

/** 14:30 in India on Saturday 26 December. */
const NOW = Date.UTC(2026, 11, 26, 9, 0);
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

afterEach(() => {
  vi.useRealTimers();
});

describe("how long ago (CR-238)", () => {
  it("CR-238 says minutes, hours, then the reader's own days, both ways, and nothing past a week", () => {
    expect(formatAge(NOW - 20_000, NOW)).toBe("now");
    expect(formatAge(NOW - 5 * MINUTE, NOW)).toBe("5 minutes ago");
    expect(formatAge(NOW - HOUR, NOW)).toBe("1 hour ago");
    expect(formatAge(NOW + 2 * HOUR, NOW)).toBe("in 2 hours");
    expect(formatAge(NOW - DAY, NOW)).toBe("yesterday");
    expect(formatAge(NOW + DAY, NOW)).toBe("tomorrow");
    // 23:30 on the 24th in India: two days back there, though 39 hours ago.
    expect(formatAge(Date.UTC(2026, 11, 24, 18, 0), NOW)).toBe("2 days ago");
    expect(formatAge(NOW - 6 * DAY, NOW)).toBe("6 days ago");
    expect(formatAge(NOW - 7 * DAY, NOW)).toBeNull();
  });

  it("CR-238 keeps the exact time beside the age, and falls back to the date", () => {
    expect(formatMomentAge(NOW - 2 * HOUR, NOW)).toBe("26 Dec, 12:30 (2 hours ago)");
    expect(formatAgeOrDate(NOW - 10 * DAY, NOW)).toBe("16 Dec 2026");
  });

  it("CR-238 goes on counting while the page stays open, with the exact time on hover", () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    render(<Age at={NOW - 2 * MINUTE} />);
    const age = screen.getByText("2 minutes ago");
    expect(age.getAttribute("title")).toBe("26 Dec 2026, 14:28 (GMT+5:30)");
    act(() => {
      vi.advanceTimersByTime(3 * MINUTE);
    });
    expect(age.textContent).toBe("5 minutes ago");
  });
});

describe("whose time it is (CR-238)", () => {
  beforeEach(() => {
    resetSdk();
  });

  it("CR-238 gives the recipient's time only when their clock differs, with the day when that differs", () => {
    const at = Date.UTC(2026, 11, 28, 9, 30);
    expect(momentForBoth(at, "Europe/London")).toBe("28 Dec, 15:00 (9:30 for them)");
    expect(momentForBoth(Date.UTC(2026, 11, 28, 22, 0), "America/New_York")).toBe(
      "29 Dec, 3:30 (28 Dec, 17:00 for them)",
    );
    expect(momentForBoth(at, "Asia/Colombo")).toBe("28 Dec, 15:00");
    expect(momentForBoth(at, null)).toBe("28 Dec, 15:00");
    expect(momentForBoth(at, "Mars/Base_One")).toBe("28 Dec, 15:00");
  });

  it("CR-238 names the reader's zone, and when a day counted in UTC starts for them", () => {
    render(
      <>
        <OwnTimeNote />
        <CountedDayNote />
      </>,
    );
    expect(
      screen.getByText(/Times are in your time zone: Kolkata, India \(GMT\+5:30\)\./),
    ).toBeTruthy();
    expect(screen.getByText(/each one starts at 5:30 your time/)).toBeTruthy();
  });

  it("CR-238 the schedule says a next email's time here and there", async () => {
    installNetwork(
      scheduleRoutes([
        scheduledPerson({
          timeZone: "Europe/London",
          emails: [{ step: 1, state: "planned", at: Date.UTC(new Date().getFullYear(), 0, 5, 9) }],
        }),
      ]),
    );
    // The row is on the days shown only when its email is near today.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(new Date().getFullYear(), 0, 4, 12));
    renderAppAt("/schedule");
    expect(await screen.findByText("Email 1 from 5 Jan, 14:30 (9:00 for them)")).toBeTruthy();
    expect(screen.getByText(/Times are in your time zone: Kolkata/)).toBeTruthy();
  });

  it("CR-238 the person's own menu shows their time and zone", async () => {
    installNetwork(readyRoutes());
    renderAppAt("/people");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /@/ }));
    const menu = await screen.findByRole("menu");
    expect(
      within(menu).getByText(/Your time: \d+:\d\d in Kolkata, India \(GMT\+5:30\)/),
    ).toBeTruthy();
  });
});
