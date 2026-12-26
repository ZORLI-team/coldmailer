// CR-049 (decided by the owner at G1, 2026-11-16): an approved reply keeps
// the mailbox's spacing, but takes the next slot ahead of any queued cold
// send, also when the daily cap is used up (CR-200). Queued cold slots move back behind it, still spaced
// and within their day's cap (AC-F021-2). Pure functions, fixed clock.
import { RAMP_START_PER_DAY, SEND_SPACING_MIN_SECONDS } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { MS_PER_DAY, MS_PER_SECOND } from "@ce/core/time";
import { describe, expect, it } from "vitest";
import { DEFAULT_PACING_POLICY } from "./policy.ts";
import { dayOf, reserve } from "./slots.ts";
import { newPacingState, type PacingState } from "./state.ts";

const START = Date.UTC(2100, 0, 4, 9);
const GAP = SEND_SPACING_MIN_SECONDS * MS_PER_SECOND;
const fresh = () => newPacingState({ mailboxId: newId("mbx"), workspaceId: newId("ws") });
const lowest = () => 0;
const highest = () => 0.999_999;

function cold(state: PacingState, key: string, now = START) {
  return reserve(state, key, DEFAULT_PACING_POLICY, now, lowest);
}

function reply(state: PacingState, key: string, now = START) {
  return reserve(state, key, DEFAULT_PACING_POLICY, now, lowest, {
    priority: "reply",
    turn: null,
  });
}

/** One slot leaving now (`a`) and `queued` cold slots waiting behind it. */
function withQueue(queued: readonly string[]): PacingState {
  let state = cold(fresh(), "a").state;
  for (const key of queued) state = cold(state, key).state;
  return state;
}

function slotAt(state: PacingState, key: string): number | undefined {
  return state.slots.find((slot) => slot.key === key)?.at;
}

describe("reply priority (CR-049)", () => {
  it("AC-F021-2 CR-049 an approved reply takes the next free slot ahead of queued cold sends", () => {
    const queued = withQueue(["b", "c"]);
    expect([slotAt(queued, "b"), slotAt(queued, "c")]).toEqual([START + GAP, START + 2 * GAP]);

    const { state, answer } = reply(queued, "r");
    // The slots in the 24 hours up to it: the one leaving now and its own (CR-139).
    expect(answer).toMatchObject({ ok: true, key: "r", at: START + GAP, slotsThatDay: 2 });
    expect(slotAt(state, "b")).toBe(START + 2 * GAP);
    expect(slotAt(state, "c")).toBe(START + 3 * GAP);
    // A moved cold send asking again under its key is told its new, later slot.
    expect(cold(state, "b").answer).toMatchObject({ ok: true, at: START + 2 * GAP });
  });

  it("AC-F021-2 CR-049 a reply keeps the spacing after the slot leaving now, and replies keep their order", () => {
    const first = reply(withQueue(["b"]), "r1");
    expect(first.answer).toMatchObject({ ok: true, at: START + GAP });
    const second = reply(first.state, "r2");
    expect(second.answer).toMatchObject({ ok: true, at: START + 2 * GAP });
    expect(slotAt(second.state, "b")).toBe(START + 3 * GAP);
    // A cold send asked for later still queues behind every slot.
    expect(cold(second.state, "c").answer).toMatchObject({ ok: true, at: START + 4 * GAP });
  });

  it("AC-F021-2 CR-049 a reply on an idle mailbox leaves at once; a queued slot already far enough behind stays", () => {
    const idle = reply(fresh(), "r");
    expect(idle.answer).toMatchObject({ ok: true, at: START });
    const later = START + MS_PER_DAY / 4;
    const pushedOut: PacingState = {
      ...fresh(),
      rampStartedAt: START,
      slots: [
        { key: "a", at: START },
        { key: "b", at: later },
      ],
    };
    const { state, answer } = reply(pushedOut, "r");
    expect(answer).toMatchObject({ ok: true, at: START + GAP });
    expect(slotAt(state, "b")).toBe(later);
  });

  it("AC-F021-2 CR-236 a reply that draws a long gap still leaves before a cold send that drew a short one", () => {
    const queued = withQueue(["b", "c"]);
    const { state, answer } = reserve(queued, "r", DEFAULT_PACING_POLICY, START, highest, {
      priority: "reply",
      turn: null,
    });
    // The reply takes the first queued slot, and both cold sends wait behind it.
    expect(answer).toMatchObject({ ok: true, at: START + GAP });
    expect(slotAt(state, "b")).toBeGreaterThanOrEqual(START + 2 * GAP);
    const times = state.slots.map((slot) => slot.at).sort((left, right) => left - right);
    times.slice(1).forEach((at, index) => {
      expect(at - (times[index] ?? 0)).toBeGreaterThanOrEqual(GAP);
    });
    // A second reply keeps its place behind the first.
    const second = reply(state, "r2");
    expect(second.answer).toMatchObject({ ok: true, at: START + 2 * GAP });
  });

  it("AC-F021-2 CR-200 a reply counts toward the daily cap but never waits for it: only cold sends make room", () => {
    let state = fresh();
    for (let index = 0; index < RAMP_START_PER_DAY; index += 1)
      state = cold(state, `due-${String(index)}`, START + index * GAP).state;
    const now = START + RAMP_START_PER_DAY * GAP;
    const { state: after, answer } = reply(state, "r", now);
    expect(answer).toEqual({
      ok: true,
      key: "r",
      at: now,
      dailyCap: RAMP_START_PER_DAY,
      slotsThatDay: RAMP_START_PER_DAY + 1,
    });
    // One over the cap: a cold send waits until two of the day's sends have left the 24 hours.
    expect(cold(after, "next", now).answer).toEqual({
      ok: false,
      reason: "daily_cap",
      retryAt: START + GAP + MS_PER_DAY,
    });
  });

  it("AC-F021-2 CR-200 a second reply on a full day still keeps the gap after the first", () => {
    let state = fresh();
    for (let index = 0; index < RAMP_START_PER_DAY; index += 1)
      state = cold(state, `due-${String(index)}`, START + index * GAP).state;
    const now = START + RAMP_START_PER_DAY * GAP;
    const second = reply(reply(state, "r1", now).state, "r2", now);
    expect(second.answer).toMatchObject({ ok: true, at: now + GAP });
  });

  it("AC-F021-2 CR-049 a day full only of queued cold sends gives the reply its slot and moves the last cold one a day on", () => {
    const keys = Array.from({ length: RAMP_START_PER_DAY - 1 }, (_, index) => `q-${String(index)}`);
    const queued = withQueue(keys);
    expect(cold(queued, "one-too-many").answer).toMatchObject({ ok: false, reason: "daily_cap" });

    const { state, answer } = reply(queued, "r");
    expect(answer).toMatchObject({ ok: true, at: START + GAP, dailyCap: RAMP_START_PER_DAY });
    const today = state.slots.filter((slot) => dayOf(slot.at) === dayOf(START));
    expect(today).toHaveLength(RAMP_START_PER_DAY);
    const last = `q-${String(RAMP_START_PER_DAY - 2)}`;
    expect(slotAt(state, last)).toBe(START + MS_PER_DAY);
  });
});
