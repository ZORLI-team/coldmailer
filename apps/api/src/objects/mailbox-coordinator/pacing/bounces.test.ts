// T-027: the bounce pause (AC-F021-3). Pure functions with a fixed clock.
import {
  BOUNCE_PAUSE_MIN,
  BOUNCE_PAUSE_RATE,
  BOUNCE_PAUSE_WINDOW_DAYS,
  COMPLAINT_PAUSE_MIN,
  COMPLAINT_PAUSE_RATE,
  REFUSAL_PAUSE_MIN,
  REFUSAL_PAUSE_RATE,
} from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import {
  bounceWindow,
  pause as pauseByHand,
  problemWindow,
  recordProblem,
  resume,
} from "./bounces.ts";
import { DEFAULT_PACING_POLICY } from "./policy.ts";
import { MS_PER_DAY } from "./slots.ts";
import { newPacingState, type PacingState } from "./state.ts";

const START = Date.UTC(2100, 0, 4, 9);
const MS_PER_MINUTE = 60_000;
/** One bounce may pause, so a test sees the rate alone. */
const RATE_ONLY = { ...DEFAULT_PACING_POLICY, bouncePauseMin: 1 };

/** A mailbox that sent `count` messages, one a minute, ending at `end`. */
function sent(count: number, end: number): PacingState {
  const slots = Array.from({ length: count }, (_, index) => ({
    key: `send-${index}`,
    at: end - (count - 1 - index) * MS_PER_MINUTE,
  }));
  return {
    ...newPacingState({ mailboxId: newId("mbx"), workspaceId: newId("ws") }),
    rampStartedAt: slots[0]?.at ?? null,
    slots,
  };
}

/** The fewest bounces among `sends` that are above BOUNCE_PAUSE_RATE. */
function bouncesToPause(sends: number): number {
  return Math.floor(sends * BOUNCE_PAUSE_RATE) + 1;
}

function bounce(state: PacingState, count: number, now: number) {
  let current = state;
  const results = [];
  for (let index = 0; index < count; index += 1) {
    const result = recordProblem(current, "bounce", `send-${index}`, RATE_ONLY, now);
    current = result.state;
    results.push(result);
  }
  return { state: current, results };
}

describe("bounce pause", () => {
  it("AC-F021-3 a bounce rate above BOUNCE_PAUSE_RATE pauses the mailbox, once", () => {
    const sends = 100;
    const needed = bouncesToPause(sends);
    const { state, results } = bounce(sent(sends, START), needed, START);
    expect(results.slice(0, -1).every((result) => result.pause === null)).toBe(true);
    expect(results.at(-1)?.pause).toBe("bounce_rate");
    expect(results.at(-1)?.window).toEqual({ sent: sends, bounced: needed, rate: needed / sends });
    expect(state.pausedAt).toBe(START);
    const more = recordProblem(state, "bounce", "send-99", DEFAULT_PACING_POLICY, START);
    expect(more.pause).toBeNull();
  });

  it("AC-F021-3 a rate at BOUNCE_PAUSE_RATE exactly does not pause", () => {
    const sends = 100;
    const atRate = Math.round(sends * BOUNCE_PAUSE_RATE);
    const { state } = bounce(sent(sends, START), atRate, START);
    expect(bounceWindow(state, START).rate).toBe(BOUNCE_PAUSE_RATE);
    expect(state.pausedAt).toBeNull();
  });

  it("AC-F021-3 only the last BOUNCE_PAUSE_WINDOW_DAYS count", () => {
    const sends = 100;
    const old = bounce(sent(sends, START), bouncesToPause(sends) - 1, START).state;
    const later = START + BOUNCE_PAUSE_WINDOW_DAYS * MS_PER_DAY + MS_PER_MINUTE;
    // A week later the old sends and bounces have left the window; a few new sends go out.
    const fresh = {
      ...old,
      slots: [...old.slots, ...[1, 2, 3].map((n) => ({ key: `new-${n}`, at: later - n }))],
    };
    expect(bounceWindow(fresh, later)).toMatchObject({ sent: 3, bounced: 0 });
    const result = recordProblem(fresh, "bounce", "new-1", RATE_ONLY, later);
    expect(result.window).toMatchObject({ sent: 3, bounced: 1 });
    expect(result.pause).toBe("bounce_rate");
  });

  it("AC-F021-3 the same bounce reported twice counts once; no send yet means no rate", () => {
    const state = sent(10, START);
    const once = recordProblem(
      state,
      "bounce",
      "send-1",
      { ...DEFAULT_PACING_POLICY, bouncePauseRate: 0.5 },
      START,
    );
    const twice = recordProblem(once.state, "bounce", "send-1", DEFAULT_PACING_POLICY, START);
    expect(twice.state.bounces).toHaveLength(1);
    expect(twice.pause).toBeNull();
    const none = sent(0, START);
    expect(recordProblem(none, "bounce", "x", DEFAULT_PACING_POLICY, START)).toMatchObject({
      pause: null,
      window: { sent: 0, bounced: 1, rate: 0 },
    });
  });

  it("AC-F021-3 resuming starts the window over; late bounces of earlier sends do not count", () => {
    const sends = 20;
    const paused = bounce(sent(sends, START), bouncesToPause(sends), START).state;
    expect(paused.pausedAt).toBe(START);
    const resumedAt = START + MS_PER_MINUTE;
    const { state, resumed } = resume(paused, resumedAt);
    expect(resumed).toBe(true);
    expect(state).toMatchObject({ pausedAt: null, windowStartsAt: resumedAt });
    expect(bounceWindow(state, resumedAt)).toMatchObject({ sent: 0, bounced: 0 });
    const withNew = { ...state, slots: [...state.slots, { key: "after", at: resumedAt }] };
    const late = recordProblem(withNew, "bounce", "send-19", DEFAULT_PACING_POLICY, resumedAt + 1);
    expect(late.window).toMatchObject({ sent: 1, bounced: 0 });
    expect(late.pause).toBeNull();
    expect(resume(state, resumedAt).resumed).toBe(false);
  });

  it("CR-183 AC-F021-3 a new mailbox pauses from BOUNCE_PAUSE_MIN bounces on, not at its first", () => {
    const record = (count: number, policy = DEFAULT_PACING_POLICY) => {
      let state = sent(10, START);
      for (let index = 0; index < count; index += 1)
        ({ state } = recordProblem(state, "bounce", `send-${index}`, policy, START));
      return state;
    };
    expect(record(BOUNCE_PAUSE_MIN - 1).pausedAt).toBeNull();
    expect(record(BOUNCE_PAUSE_MIN)).toMatchObject({ pausedAt: START, pausedFor: "bounce_rate" });
    // A mailbox or workspace may choose another minimum.
    const five = { ...DEFAULT_PACING_POLICY, bouncePauseMin: 5 };
    expect(record(4, five).pausedAt).toBeNull();
    expect(record(5, five).pausedAt).toBe(START);
  });

  it.each([
    ["refusal", REFUSAL_PAUSE_MIN, REFUSAL_PAUSE_RATE, "refusal_rate"],
    ["complaint", COMPLAINT_PAUSE_MIN, COMPLAINT_PAUSE_RATE, "complaint_rate"],
  ] as const)(
    "CR-169 a %s pauses only from its minimum and above its rate, apart from bounces",
    (kind, least, rate, reason) => {
      const record = (sends: number, count: number) => {
        let state = sent(sends, START);
        let pause = null;
        for (let index = 0; index < count; index += 1) {
          const result = recordProblem(state, kind, `send-${index}`, DEFAULT_PACING_POLICY, START);
          ({ state, pause } = result);
        }
        return { state, pause };
      };
      // Few sends: one short of the minimum never pauses, whatever the rate.
      expect(record(10, least - 1).pause).toBeNull();
      const few = record(10, least);
      expect(few.pause).toBe(reason);
      expect(few.state).toMatchObject({ pausedAt: START, pausedFor: reason });
      expect(bounceWindow(few.state, START).bounced).toBe(0);
      expect(problemWindow(few.state, kind, START).bounced).toBe(least);
      // Many sends: the minimum alone is below the rate.
      expect(record(Math.ceil(least / rate) + 1, least).pause).toBeNull();
    },
  );

  it("CR-169 a limit passed while a person's pause holds takes it over; resuming clears it", () => {
    const manual: PacingState = { ...sent(10, START), pausedAt: START - 1, pausedFor: "manual" };
    const { state, pause } = recordProblem(manual, "bounce", "send-1", RATE_ONLY, START);
    expect(pause).toBe("bounce_rate");
    expect(state).toMatchObject({ pausedAt: START, pausedFor: "bounce_rate" });
    expect(resume(state, START).state).toMatchObject({ pausedAt: null, pausedFor: null });
  });

  it("CR-168 a person pauses the mailbox once; one a limit paused is left as it is", () => {
    const { state, paused } = pauseByHand(sent(10, START), START);
    expect(paused).toBe(true);
    expect(state).toMatchObject({ pausedAt: START, pausedFor: "manual" });
    expect(pauseByHand(state, START + 1)).toEqual({ state, paused: false });
    const limited: PacingState = { ...state, pausedFor: "bounce_rate" };
    expect(pauseByHand(limited, START + 1)).toEqual({ state: limited, paused: false });
  });

  it("CR-169 resuming a person's own pause keeps what was counted", () => {
    const state = recordProblem(sent(100, START), "bounce", "send-1", DEFAULT_PACING_POLICY, START);
    const manual: PacingState = { ...state.state, pausedAt: START, pausedFor: "manual" };
    const resumed = resume(manual, START + MS_PER_MINUTE).state;
    expect(resumed.windowStartsAt).toBe(manual.windowStartsAt);
    expect(bounceWindow(resumed, START + MS_PER_MINUTE).bounced).toBe(1);
  });
});
