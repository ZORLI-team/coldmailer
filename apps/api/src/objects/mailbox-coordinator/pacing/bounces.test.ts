// T-027: the bounce pause (AC-F021-3). Pure functions with a fixed clock.
import { BOUNCE_PAUSE_RATE, BOUNCE_PAUSE_WINDOW_DAYS } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { bounceWindow, recordBounce, resume } from "./bounces.ts";
import { DEFAULT_PACING_POLICY } from "./policy.ts";
import { MS_PER_DAY } from "./slots.ts";
import { newPacingState, type PacingState } from "./state.ts";

const START = Date.UTC(2100, 0, 4, 9);
const MS_PER_MINUTE = 60_000;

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
    const result = recordBounce(current, `send-${index}`, DEFAULT_PACING_POLICY, now);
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
    expect(results.slice(0, -1).every((result) => !result.pause)).toBe(true);
    expect(results.at(-1)?.pause).toBe(true);
    expect(results.at(-1)?.window).toEqual({ sent: sends, bounced: needed, rate: needed / sends });
    expect(state.pausedAt).toBe(START);
    const more = recordBounce(state, "send-99", DEFAULT_PACING_POLICY, START);
    expect(more.pause).toBe(false);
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
    const result = recordBounce(fresh, "new-1", DEFAULT_PACING_POLICY, later);
    expect(result.window).toMatchObject({ sent: 3, bounced: 1 });
    expect(result.pause).toBe(true);
  });

  it("AC-F021-3 the same bounce reported twice counts once; no send yet means no rate", () => {
    const state = sent(10, START);
    const once = recordBounce(
      state,
      "send-1",
      { ...DEFAULT_PACING_POLICY, bouncePauseRate: 0.5 },
      START,
    );
    const twice = recordBounce(once.state, "send-1", DEFAULT_PACING_POLICY, START);
    expect(twice.state.bounces).toHaveLength(1);
    expect(twice.pause).toBe(false);
    const none = sent(0, START);
    expect(recordBounce(none, "x", DEFAULT_PACING_POLICY, START)).toMatchObject({
      pause: false,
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
    const late = recordBounce(withNew, "send-19", DEFAULT_PACING_POLICY, resumedAt + 1);
    expect(late.window).toMatchObject({ sent: 1, bounced: 0 });
    expect(late.pause).toBe(false);
    expect(resume(state, resumedAt).resumed).toBe(false);
  });
});
