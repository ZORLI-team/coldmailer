// T-039: the loop of one enrolment's Workflow, driven by a fake runner.
import { RETRY_DELAYS_SECONDS, SEQUENCE_CHECKS_MAX } from "@ce/core/constants";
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

const FALLBACK: CheckResult = { done: true, status: "x" };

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

  it("CR-139 a check that fails after its retries waits the last retry delay and checks again", async () => {
    const answers: (CheckResult | Error)[] = [
      new Error("D1 unavailable"),
      new Error("D1 unavailable"),
      { done: true, status: "completed" },
    ];
    const { log, runner } = recordingRunner();
    const outcome = await runSequence(runner, () => {
      const next = answers.shift();
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next ?? FALLBACK);
    });
    const waitMs = (RETRY_DELAYS_SECONDS.at(-1) ?? 0) * 1000;
    expect(outcome).toEqual({ status: "completed", checks: 1 });
    expect(log).toEqual([
      "check 1",
      `failure 1 (${String(waitMs)} ms)`,
      "check 1 after failure 1",
      `failure 2 (${String(waitMs)} ms)`,
      "check 1 after failure 2",
    ]);
  });

  it("CR-139 gives up after SEQUENCE_CHECKS_MAX failed checks", async () => {
    const { runner } = recordingRunner();
    await expect(
      runSequence(runner, () => Promise.reject(new Error("always down"))),
    ).rejects.toThrow("always down");
  });
});
