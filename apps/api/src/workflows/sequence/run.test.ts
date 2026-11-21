// T-039: the loop of one enrolment's Workflow, driven by a fake runner.
import { SEQUENCE_CHECKS_MAX } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import type { CheckResult } from "../../features/sequences/engine.ts";
import { runSequence, type StepRunner } from "./run.ts";

function recordingRunner() {
  const log: string[] = [];
  const runner: StepRunner = {
    check: (name, run) => {
      log.push(name);
      return run();
    },
    wait: (name, ms) => {
      log.push(`${name} (${ms} ms)`);
      return Promise.resolve();
    },
  };
  return { log, runner };
}

describe("the sequence loop", () => {
  it("AC-F032-2 checks, waits as each check says (none for a zero wait), until a check is done", async () => {
    const answers: CheckResult[] = [
      { done: false, waitMs: 0 },
      { done: false, waitMs: 5000 },
      { done: true, status: "completed" },
    ];
    const { log, runner } = recordingRunner();
    const outcome = await runSequence(runner, () =>
      Promise.resolve(answers.shift() ?? { done: true, status: "x" }),
    );
    expect(outcome).toEqual({ status: "completed", checks: 3 });
    expect(log).toEqual(["check 1", "check 2", "wait 2 (5000 ms)", "check 3"]);
  });

  it("gives the check its count, and ends after one check past SEQUENCE_CHECKS_MAX", async () => {
    const counts: number[] = [];
    const { runner } = recordingRunner();
    const outcome = await runSequence(runner, (count) => {
      counts.push(count);
      return Promise.resolve({ done: false, waitMs: 1 });
    });
    expect(outcome).toEqual({ status: "expired", checks: SEQUENCE_CHECKS_MAX + 1 });
    expect(counts.at(-1)).toBe(SEQUENCE_CHECKS_MAX + 1);
  });
});
