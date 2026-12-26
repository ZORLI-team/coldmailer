// T-027: send slots respect the daily cap, the ramp and random spacing
// (AC-F021-2). Pure functions with a fixed clock and scripted randomness.
import {
  DAILY_CAP_WARMED,
  RAMP_START_PER_DAY,
  RAMP_STEP_PER_DAY,
  SEND_SPACING_MAX_SECONDS,
  SEND_SPACING_MIN_SECONDS,
} from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { MS_PER_DAY, MS_PER_SECOND } from "@ce/core/time";
import { describe, expect, it } from "vitest";
import { DEFAULT_PACING_POLICY, resolvePolicy } from "./policy.ts";
import { capAt, dailyCapOn, dayOf, release, reserve, spacingMs } from "./slots.ts";
import { newPacingState, type PacingState } from "./state.ts";

const START = Date.UTC(2100, 0, 4, 9);
const fresh = () => newPacingState({ mailboxId: newId("mbx"), workspaceId: newId("ws") });
const lowest = () => 0;
const highest = () => 0.999_999;

/** Reserves `count` slots in a row at `now`, each spaced by `random`. */
function reserveMany(state: PacingState, count: number, now: number, random = lowest) {
  let current = state;
  const answers = [];
  for (let index = 0; index < count; index += 1) {
    const result = reserve(current, `send-${now}-${index}`, DEFAULT_PACING_POLICY, now, random);
    current = result.state;
    answers.push(result.answer);
  }
  return { state: current, answers };
}

describe("send slots", () => {
  it("AC-F021-2 the ramp starts at RAMP_START_PER_DAY, adds RAMP_STEP_PER_DAY a day and stops at the warmed cap", () => {
    expect(dailyCapOn(0, DEFAULT_PACING_POLICY)).toBe(RAMP_START_PER_DAY);
    expect(dailyCapOn(1, DEFAULT_PACING_POLICY)).toBe(RAMP_START_PER_DAY + RAMP_STEP_PER_DAY);
    expect(dailyCapOn(3, DEFAULT_PACING_POLICY)).toBe(RAMP_START_PER_DAY + 3 * RAMP_STEP_PER_DAY);
    const warmedOn = Math.ceil((DAILY_CAP_WARMED - RAMP_START_PER_DAY) / RAMP_STEP_PER_DAY);
    expect(dailyCapOn(warmedOn, DEFAULT_PACING_POLICY)).toBe(DAILY_CAP_WARMED);
    expect(dailyCapOn(warmedOn + 30, DEFAULT_PACING_POLICY)).toBe(DAILY_CAP_WARMED);
    const none = { rampStartedAt: null, rampDays: null };
    expect(capAt(none, START, DEFAULT_PACING_POLICY)).toBe(RAMP_START_PER_DAY);
    // A state kept before CR-139 still counts calendar days.
    const legacy = { rampStartedAt: START, rampDays: null };
    expect(capAt(legacy, START + 2 * MS_PER_DAY, DEFAULT_PACING_POLICY)).toBe(
      RAMP_START_PER_DAY + 2 * RAMP_STEP_PER_DAY,
    );
    // CR-139: the ramp climbs on the days the mailbox sent, not across a pause.
    const paused = { rampStartedAt: START, rampDays: { used: 2, lastDay: dayOf(START) + 1 } };
    expect(capAt(paused, START + 9 * MS_PER_DAY, DEFAULT_PACING_POLICY)).toBe(
      RAMP_START_PER_DAY + 2 * RAMP_STEP_PER_DAY,
    );
    expect(capAt(paused, START + MS_PER_DAY, DEFAULT_PACING_POLICY)).toBe(
      RAMP_START_PER_DAY + RAMP_STEP_PER_DAY,
    );
  });

  it("AC-F021-2 spacing is random between SEND_SPACING_MIN_SECONDS and SEND_SPACING_MAX_SECONDS", () => {
    expect(spacingMs(DEFAULT_PACING_POLICY, lowest)).toBe(SEND_SPACING_MIN_SECONDS * MS_PER_SECOND);
    expect(spacingMs(DEFAULT_PACING_POLICY, highest)).toBe(
      SEND_SPACING_MAX_SECONDS * MS_PER_SECOND,
    );
    const middle = spacingMs(DEFAULT_PACING_POLICY, () => 0.5);
    expect(middle).toBeGreaterThan(SEND_SPACING_MIN_SECONDS * MS_PER_SECOND);
    expect(middle).toBeLessThan(SEND_SPACING_MAX_SECONDS * MS_PER_SECOND);
  });

  it("AC-F021-2 the first slot is now; each next one a random gap after the last, never before now", () => {
    const first = reserve(fresh(), "a", DEFAULT_PACING_POLICY, START, highest);
    expect(first.answer).toEqual({
      ok: true,
      key: "a",
      at: START,
      dailyCap: RAMP_START_PER_DAY,
      slotsThatDay: 1,
    });
    expect(first.state.rampStartedAt).toBe(START);
    const second = reserve(first.state, "b", DEFAULT_PACING_POLICY, START, highest);
    expect(second.answer).toMatchObject({
      ok: true,
      at: START + SEND_SPACING_MAX_SECONDS * MS_PER_SECOND,
      slotsThatDay: 2,
    });
    const later = START + MS_PER_DAY / 4;
    const third = reserve(second.state, "c", DEFAULT_PACING_POLICY, later, lowest);
    expect(third.answer).toMatchObject({ ok: true, at: later });
  });

  it("AC-F021-2 a day holds no more slots than its cap; the next day it sends allows one ramp step more", () => {
    const { state, answers } = reserveMany(fresh(), RAMP_START_PER_DAY, START);
    expect(answers.every((answer) => answer.ok)).toBe(true);
    const full = reserve(state, "one-too-many", DEFAULT_PACING_POLICY, START, lowest);
    expect(full.answer).toEqual({
      ok: false,
      reason: "daily_cap",
      retryAt: START + MS_PER_DAY,
    });
    expect(full.state.slots).toHaveLength(RAMP_START_PER_DAY);

    // Two days later is only its second sending day (CR-139).
    const nextDay = START + 2 * MS_PER_DAY;
    const tomorrow = reserveMany(full.state, RAMP_START_PER_DAY + RAMP_STEP_PER_DAY + 1, nextDay);
    expect(tomorrow.answers.filter((answer) => answer.ok)).toHaveLength(
      RAMP_START_PER_DAY + RAMP_STEP_PER_DAY,
    );
    expect(tomorrow.answers.at(-1)).toMatchObject({ ok: false, reason: "daily_cap" });
  });

  it("CR-220 a slot tomorrow does not raise today's cap", () => {
    const lastMinute = (dayOf(START) + 1) * MS_PER_DAY - 30 * MS_PER_SECOND;
    const { state } = reserveMany(fresh(), 1, lastMinute);
    const across = reserve(state, "tomorrow", DEFAULT_PACING_POLICY, lastMinute, highest);
    expect(across.answer).toMatchObject({ ok: true });
    expect(across.state.slots.at(-1)?.at).toBeGreaterThan(lastMinute + 30 * MS_PER_SECOND);
    expect(capAt(across.state, lastMinute, DEFAULT_PACING_POLICY)).toBe(RAMP_START_PER_DAY);
  });

  it("CR-139 the cap holds over any 24 hours, not the UTC day, so a working day across midnight UTC keeps it", () => {
    const policy = resolvePolicy({ dailyCap: 3, rampStartPerDay: 3, rampStepPerDay: 0 });
    const evening = (dayOf(START) + 1) * MS_PER_DAY - 3_600_000;
    let state = fresh();
    for (const key of ["a", "b", "c"]) state = reserve(state, key, policy, evening, lowest).state;
    const morning = evening + 2 * 3_600_000;
    expect(dayOf(morning)).toBe(dayOf(evening) + 1);
    expect(reserve(state, "d", policy, morning, lowest).answer).toEqual({
      ok: false,
      reason: "daily_cap",
      retryAt: evening + MS_PER_DAY,
    });
  });

  it("CR-139 a slot long past its time was never used: the send queues again instead of leaving with the others", () => {
    const first = reserve(fresh(), "held", DEFAULT_PACING_POLICY, START, lowest);
    const second = reserve(first.state, "other", DEFAULT_PACING_POLICY, START, lowest);
    const later = START + 3_600_000;
    const again = reserve(second.state, "held", DEFAULT_PACING_POLICY, later, lowest);
    expect(again.answer).toMatchObject({ ok: true, at: later });
    expect(again.state.slots.filter((slot) => slot.key === "held")).toHaveLength(1);
    // Within SEND_SPACING_MAX_SECONDS of its time, a retry keeps its slot.
    const onTime = START + SEND_SPACING_MAX_SECONDS * MS_PER_SECOND;
    expect(
      reserve(second.state, "held", DEFAULT_PACING_POLICY, onTime, lowest).answer,
    ).toMatchObject({ ok: true, at: START });
  });

  it("AC-F021-2 the same send keeps its slot; a released slot is free again", () => {
    const first = reserve(fresh(), "msg-1", DEFAULT_PACING_POLICY, START, lowest);
    const again = reserve(first.state, "msg-1", DEFAULT_PACING_POLICY, START + 1, highest);
    expect(again.answer).toEqual(first.answer);
    expect(again.state.slots).toHaveLength(1);
    const released = release(again.state, "msg-1");
    expect(released.slots).toEqual([]);
    expect(reserve(released, "msg-2", DEFAULT_PACING_POLICY, START, lowest).answer).toMatchObject({
      ok: true,
      at: START,
    });
  });

  it("AC-F021-2 a paused or stopped mailbox gets no slot", () => {
    const paused = { ...fresh(), pausedAt: START };
    expect(reserve(paused, "a", DEFAULT_PACING_POLICY, START, lowest).answer).toEqual({
      ok: false,
      reason: "paused",
    });
    const stopped = { ...fresh(), stopped: true };
    expect(reserve(stopped, "a", DEFAULT_PACING_POLICY, START, lowest).answer).toEqual({
      ok: false,
      reason: "stopped",
    });
  });

  it("T-027 a workspace's own sending values replace the constants; a contradictory one is refused", () => {
    const policy = resolvePolicy({ dailyCap: 2, rampStartPerDay: 10 });
    expect(policy).toMatchObject({ dailyCap: 2, rampStepPerDay: RAMP_STEP_PER_DAY });
    expect(dailyCapOn(0, policy)).toBe(2);
    expect(() => resolvePolicy({ spacingMinSeconds: SEND_SPACING_MAX_SECONDS + 1 })).toThrow(
      expect.objectContaining({ code: "validation.invalid_input" }),
    );
    expect(() => resolvePolicy({ dailyCap: -1 })).toThrow(
      expect.objectContaining({ code: "validation.invalid_input" }),
    );
  });
});
