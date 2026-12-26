// CR-202: when each waiting email should go. The forecast plays the mailbox's
// next days through in the turns it sends in. Pure functions, a fixed clock.
import { DAILY_CAP_WARMED } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { MS_PER_DAY } from "@ce/core/time";
import { describe, expect, it } from "vitest";
import { forecast, type Coming } from "./forecast.ts";
import { resolvePolicy } from "./policy.ts";
import { dayOf, reserve } from "./slots.ts";
import { newPacingState } from "./state.ts";

/** A Monday, 08:00 UTC. */
const START = Date.UTC(2100, 0, 4, 8);
const WINDOW = { days: ["mon", "tue", "wed", "thu", "fri"], start: "08:00", end: "17:30" };
const WARMED = resolvePolicy({ rampStartPerDay: DAILY_CAP_WARMED });

function firsts(count: number, then: readonly number[] = []): Coming[] {
  return Array.from({ length: count }, (_, index) => ({
    key: `e-${String(index)}`,
    turn: { followUp: false, since: START + index, timeZone: "UTC", window: WINDOW },
    from: START,
    then,
  }));
}

/** How many of the emails go on each day, in order. */
function perDay(emails: readonly { at: number }[]): number[] {
  const days = new Map<number, number>();
  for (const { at } of emails) days.set(dayOf(at), (days.get(dayOf(at)) ?? 0) + 1);
  return [...days.values()];
}

describe("the forecast (CR-202)", () => {
  it("CR-202 lays a big batch out over the days, on a new mailbox's ramp too", () => {
    const warmed = forecast(null, firsts(100), WARMED, START);
    expect(perDay(warmed.emails)).toEqual([30, 30, 30, 10]);
    expect(warmed.emails.map((each) => each.key)).toEqual(firsts(100).map((each) => each.key));
    const fresh = forecast(null, firsts(30), resolvePolicy({}), START);
    expect(perDay(fresh.emails)).toEqual([5, 7, 9, 9]);
  });

  it("CR-202 counts the follow-ups that fall due meanwhile, since they go first", () => {
    const alone = forecast(null, firsts(150), WARMED, START).emails.at(-1)?.at ?? 0;
    const followed = forecast(null, firsts(150, [3 * MS_PER_DAY]), WARMED, START);
    expect(followed.emails).toHaveLength(150);
    expect(followed.emails.at(-1)?.at ?? 0).toBeGreaterThan(alone + 2 * MS_PER_DAY);
  });

  it("CR-202 keeps the slots taken already, and stores nothing", () => {
    const empty = newPacingState({ mailboxId: newId("mbx"), workspaceId: newId("ws") });
    const { state } = reserve(empty, "e-0", WARMED, START, () => 0);
    const before = structuredClone(state);
    const view = forecast(state, firsts(2), WARMED, START);
    expect(view).toMatchObject({ paused: false, emails: [{ key: "e-0", at: START }, {}] });
    expect(view.emails[1]?.at ?? 0).toBeGreaterThan(START);
    expect(state).toEqual(before);
    expect(forecast({ ...state, pausedAt: START }, [], WARMED, START).paused).toBe(true);
  });

  it("CR-220 answers for an email due later only when it is wanted", () => {
    const due = START + 2 * MS_PER_DAY;
    const later = firsts(1).map((each) => ({ ...each, from: due }));
    expect(forecast(null, later, WARMED, START).emails).toEqual([]);
    const wanted = later.map((each) => ({ ...each, wanted: true }));
    expect(forecast(null, wanted, WARMED, START).emails[0]?.at).toBeGreaterThanOrEqual(due);
  });

  it("CR-202 is quick for the most emails it is asked about", () => {
    const zones = ["UTC", "America/New_York", "Asia/Kolkata"];
    const many = firsts(1000, [3 * MS_PER_DAY, 4 * MS_PER_DAY]).map((each, index) => ({
      ...each,
      turn: { ...each.turn, timeZone: zones[index % zones.length] ?? "UTC" },
    }));
    expect(forecast(null, many, WARMED, START).emails).toHaveLength(1000);
  });
});
