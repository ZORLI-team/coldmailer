/**
 * The loop of one enrolment's Workflow: check, then wait as the check says,
 * until the enrolment is done (AC-F032-2). Each check runs as a durable step
 * (its answer is kept, so a replay never sends twice); each wait listens for
 * the enrolment's wake event with the wait as its timeout. The loop knows
 * nothing of Workflows: tests drive it with a fake runner and clock.
 *
 * A check that still fails after its step's own retries (D1 or a binding
 * down for a while) no longer ends the Workflow with the enrolment left
 * active and nothing to drive it (CR-139): the loop waits the last of
 * RETRY_DELAYS_SECONDS and checks again, up to SEQUENCE_CHECKS_MAX failed
 * checks in all.
 */
import { RETRY_DELAYS_SECONDS, SEQUENCE_CHECKS_MAX } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import type { CheckResult } from "../../features/sequences/engine.ts";

const RETRY_AFTER_FAILURE_MS = (RETRY_DELAYS_SECONDS.at(-1) ?? 1) * MS_PER_SECOND;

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
  let failures = 0;
  for (let count = 1; count <= last; count += 1) {
    // A check tried again gets a step name of its own, so a replay answers each try as it went.
    const name = failures === 0 ? `check ${count}` : `check ${count} after failure ${failures}`;
    let result: CheckResult;
    try {
      result = await runner.check(name, () => check(count));
    } catch (error) {
      failures += 1;
      if (failures > SEQUENCE_CHECKS_MAX) throw error;
      await runner.wait(`failure ${failures}`, RETRY_AFTER_FAILURE_MS);
      count -= 1;
      continue;
    }
    if (result.done) return { status: result.status, checks: count };
    if (result.waitMs > 0) await runner.wait(`wait ${count}`, result.waitMs);
  }
  return { status: "expired", checks: last };
}
