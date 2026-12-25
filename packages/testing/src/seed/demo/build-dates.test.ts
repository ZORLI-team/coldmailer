// CR-139: the demo's messages move with the clock, as its enrolments and
// counters do, so the newest reply is a day old whenever the demo is seeded.
import { describe, expect, it } from "vitest";
import { MS_PER_DAY } from "@ce/core/time";
import { buildDemoData, demoDataAt } from "./build.ts";

const timesOf = (data: ReturnType<typeof buildDemoData>) =>
  data.threads.flatMap((thread) => thread.messages.map((message) => Date.parse(message.sentAt)));

describe("the demo's dates", () => {
  it("CR-139 moves every message by one amount, so the newest is a day before now", () => {
    const data = buildDemoData();
    const now = Date.UTC(2027, 2, 15, 12);
    const moved = timesOf(demoDataAt(data, now));
    const fixed = timesOf(data);
    expect(Math.max(...moved)).toBe(now - MS_PER_DAY);
    const shift = (moved[0] ?? 0) - (fixed[0] ?? 0);
    expect(moved).toEqual(fixed.map((time) => time + shift));
  });

  it("CR-139 never moves them back: a clock before the example keeps its dates", () => {
    const data = buildDemoData();
    expect(demoDataAt(data, Math.max(...timesOf(data)))).toBe(data);
  });
});
