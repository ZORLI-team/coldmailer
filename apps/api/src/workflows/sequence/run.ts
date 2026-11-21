/**
 * The loop of one enrolment's Workflow: check, then wait as the check says,
 * until the enrolment is done (AC-F032-2). Each check runs as a durable step
 * (its answer is kept, so a replay never sends twice); each wait listens for
 * the enrolment's wake event with the wait as its timeout. The loop knows
 * nothing of Workflows: tests drive it with a fake runner and clock.
 */
import { SEQUENCE_CHECKS_MAX } from "@ce/core/constants";
import type { CheckResult } from "../../features/sequences/engine.ts";

export interface StepRunner {
  /** Runs one check as a durable step named `name`. */
  check(name: string, run: () => Promise<CheckResult>): Promise<CheckResult>;
  /** Waits up to `ms`, or until the enrolment's wake event arrives. */
  wait(name: string, ms: number): Promise<void>;
}

export interface SequenceRunOutcome {
  readonly status: string;
  readonly checks: number;
}

export async function runSequence(
  runner: StepRunner,
  check: (count: number) => Promise<CheckResult>,
): Promise<SequenceRunOutcome> {
  // One more than the limit: that check stops the enrolment as expired.
  const last = SEQUENCE_CHECKS_MAX + 1;
  for (let count = 1; count <= last; count += 1) {
    const result = await runner.check(`check ${count}`, () => check(count));
    if (result.done) return { status: result.status, checks: count };
    if (result.waitMs > 0) await runner.wait(`wait ${count}`, result.waitMs);
  }
  return { status: "expired", checks: last };
}
