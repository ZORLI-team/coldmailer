// CR-201 (AC-F021-2): the order emails leave a full mailbox in. Follow-ups go
// before first emails, then whoever has waited longest, whichever Workflow
// wakes first. Pure functions over the pacing state, a fixed clock.
import { DAILY_CAP_WARMED, SEND_SPACING_MIN_SECONDS } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { MS_PER_DAY, MS_PER_SECOND } from "@ce/core/time";
import { describe, expect, it } from "vitest";
import { nextWindowOpening } from "../../../features/sequences/window.ts";
import { resolvePolicy } from "./policy.ts";
import { reserve } from "./slots.ts";
import { newPacingState, type PacingState, type Turn } from "./state.ts";

/** A Monday, 10:00 UTC. */
const START = Date.UTC(2100, 0, 4, 10);
const GAP = SEND_SPACING_MIN_SECONDS * MS_PER_SECOND;
const HOUR = MS_PER_DAY / 24;
const WINDOW = { days: ["mon", "tue", "wed", "thu", "fri"], start: "08:00", end: "17:30" };
const DAY_OF_TWO = resolvePolicy({ dailyCap: 2, rampStartPerDay: 2, rampStepPerDay: 0 });
const lowest = () => 0;
const fresh = () => newPacingState({ mailboxId: newId("mbx"), workspaceId: newId("ws") });

function turn(since: number, more: Partial<Turn> = {}): Turn {
  return { followUp: false, since, timeZone: "UTC", window: null, ...more };
}

function ask(state: PacingState, key: string, its: Turn, now = START, policy = DAY_OF_TWO) {
  return reserve(state, key, policy, now, lowest, { priority: "cold", turn: its });
}

/** Two emails took the day; `waiting` asked after them, in the order given. */
function fullDay(waiting: readonly (readonly [string, Turn])[]): PacingState {
  let state = fresh();
  for (const key of ["x", "y"]) state = ask(state, key, turn(START - 1)).state;
  for (const [key, its] of waiting) state = ask(state, key, its).state;
  return state;
}

const slotAt = (state: PacingState, key: string) =>
  state.slots.find((slot) => slot.key === key)?.at;

describe("the order of waiting emails (CR-201)", () => {
  it("AC-F021-2 CR-201 the room of the next day goes to who has waited longest, not to who asks first", () => {
    const [older, newer] = [turn(START + 1), turn(START + 2)];
    const state = fullDay([
      ["newer", newer],
      ["older", older],
    ]);
    // One more leaves the 24 hours only a gap later: for now there is room for one.
    const tomorrow = START + MS_PER_DAY;
    const early = ask(state, "newer", newer, tomorrow);
    expect(early.answer).toMatchObject({ ok: false, reason: "daily_cap" });
    expect(ask(early.state, "older", older, tomorrow).answer).toMatchObject({
      ok: true,
      at: tomorrow,
    });
  });

  it("AC-F021-2 CR-201 a follow-up goes before first emails that wait, however long they have", () => {
    const first = turn(START + 1);
    const followUp = turn(START + HOUR, { followUp: true });
    // Both of the day's emails have left, so nothing can move back for it.
    const state = ask(fullDay([["first", first]]), "follow-up", followUp, START + HOUR).state;
    expect(state.waiting.map((each) => each.key)).toEqual(["first", "follow-up"]);
    const tomorrow = START + MS_PER_DAY;
    const refused = ask(state, "first", first, tomorrow);
    expect(refused.answer).toMatchObject({ ok: false, reason: "daily_cap" });
    expect(ask(refused.state, "follow-up", followUp, tomorrow).answer).toMatchObject({ ok: true });
  });

  it("AC-F021-2 CR-201 a follow-up takes the slot of a first email that has not left; the first email moves on", () => {
    const state = fullDay([]);
    expect(slotAt(state, "y")).toBe(START + GAP);
    const { state: after, answer } = ask(state, "f", turn(START, { followUp: true }));
    expect(answer).toMatchObject({ ok: true, at: START + GAP });
    expect(slotAt(after, "y")).toBe(START + MS_PER_DAY);
    // A second one does not push the first follow-up away.
    expect(ask(after, "g", turn(START, { followUp: true })).answer).toMatchObject({ ok: false });
  });

  it("CR-201 an email that never comes back loses its place, and holds nobody up", () => {
    const [gone, next] = [turn(START + 1), turn(START + 2)];
    const state = fullDay([
      ["gone", gone],
      ["next", next],
    ]);
    const later = START + MS_PER_DAY + HOUR;
    const { state: after, answer } = ask(state, "next", next, later);
    expect(answer).toMatchObject({ ok: true, at: later });
    expect(after.waiting).toEqual([]);
  });

  it("CR-201 no slot outside the recipient's send window: the email waits for it to open", () => {
    const closing = Date.UTC(2100, 0, 4, 17, 29);
    const hours = { window: WINDOW };
    const { state } = ask(fresh(), "last", turn(1, hours), closing);
    const { answer } = ask(state, "late", turn(2, hours), closing);
    expect(answer).toEqual({
      ok: false,
      reason: "window",
      retryAt: Date.UTC(2100, 0, 5, 8),
    });
  });

  it("CR-201 room is kept for an email before it whose window opens later the same day", () => {
    const west = turn(START - 2, { timeZone: "America/Los_Angeles", window: WINDOW });
    const evening = Date.UTC(2100, 0, 4, 1);
    const policy = resolvePolicy({ dailyCap: 1, rampStartPerDay: 1, rampStepPerDay: 0 });
    // Los Angeles is closed at 01:00 UTC on Monday; it opens at 16:00 UTC.
    const waits = ask(fresh(), "west", west, evening, policy);
    expect(waits.answer).toMatchObject({ ok: false, retryAt: Date.UTC(2100, 0, 4, 16) });
    const other = ask(waits.state, "east", turn(START, { window: WINDOW }), START, policy);
    expect(other.answer).toMatchObject({ ok: false, reason: "daily_cap" });
  });

  it("AC-F021-2 CR-201 a hundred waiting emails all leave, in order, within the cap of any 24 hours and the window", () => {
    const policy = resolvePolicy({});
    const waiting = Array.from({ length: 100 }, (_, index) => ({
      key: `e-${String(index).padStart(3, "0")}`,
      its: turn(START + index, { window: WINDOW }),
      at: START + index,
      asked: 0,
    }));
    const sent: { key: string; at: number }[] = [];
    let state = fresh();
    while (waiting.length > 0) {
      // Those waking at the same moment come in reverse: the order must not depend on it.
      waiting.sort((left, right) => left.at - right.at || right.its.since - left.its.since);
      const next = waiting[0];
      if (next === undefined) break;
      const now = nextWindowOpening(next.at, "UTC", WINDOW) ?? next.at;
      if (now > next.at) {
        next.at = now;
        continue;
      }
      next.asked += 1;
      const result = ask(state, next.key, next.its, now, policy);
      state = result.state;
      if (result.answer.ok && result.answer.at <= now) {
        sent.push({ key: next.key, at: now });
        waiting.shift();
      } else if (result.answer.ok) next.at = result.answer.at;
      else if ("retryAt" in result.answer) next.at = result.answer.retryAt;
      expect(next.asked).toBeLessThan(10);
    }
    expect(sent.map((each) => each.key)).toEqual(sent.map((each) => each.key).sort());
    for (const { at } of sent)
      expect(
        sent.filter((each) => each.at > at - MS_PER_DAY && each.at <= at).length,
      ).toBeLessThanOrEqual(DAILY_CAP_WARMED);
  });
});
