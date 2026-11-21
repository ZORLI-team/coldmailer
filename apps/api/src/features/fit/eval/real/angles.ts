/**
 * The angles part of `pnpm eval:real` (T-081, CR-075), on the owner's
 * labelled cases (`data/eval/angles/*.jsonl`, the format of the synthetic
 * set in `data/eval/synthetic/angles/`):
 *
 * - the checker: each labelled answer is checked against its context and
 *   must fail exactly the labelled checks (`scoreAngleChecks`, as
 *   `pnpm verify` scores the synthetic set; the checker is code, so no
 *   model is asked);
 * - the real model: for each case's context, the model writes the first
 *   email's angle with the angle writer's own prompt, checks and one
 *   regeneration (`writeAngle`), and the result counts first emails that
 *   pass every check first time, after the regeneration, or end flagged
 *   (they would wait in review with the problems named).
 */
import { newId } from "@ce/core/ids";
import { checkAngle, failedChecks } from "../../../angles/check/checker.ts";
import {
  angleCaseProblems,
  scoreAngleChecks,
  type AngleEvalCase,
  type AngleEvalScore,
} from "../../../angles/eval.ts";
import type { AngleCheck, AngleFlagReason } from "../../../angles/events.ts";
import { cleanAngle, evalContextOf } from "../../../angles/fixtures/context.ts";
import { writeAngle } from "../../../angles/write.ts";
import type { ModelRunner } from "../../../models/index.ts";

export interface AngleWritingTally {
  readonly total: number;
  readonly passedFirst: number;
  readonly passedAfterRegeneration: number;
  readonly flagged: number;
  /** How often each check failed on the last try. */
  readonly failedChecks: Readonly<Partial<Record<AngleCheck, number>>>;
  /** Writings no model could finish, by reason (invalid output, no model, spend cap). */
  readonly failures: Readonly<Partial<Record<Exclude<AngleFlagReason, "check_failed">, number>>>;
}

export interface AnglesResult {
  readonly problems: readonly string[];
  readonly checker: AngleEvalScore;
  readonly writing: AngleWritingTally;
}

export async function evaluateAngles(
  runner: ModelRunner,
  cases: readonly AngleEvalCase[],
): Promise<AnglesResult> {
  const found = new Map(
    cases.map((item) => [
      item.id,
      failedChecks(checkAngle({ ...cleanAngle(), ...item.answer }, evalContextOf(item)).failures),
    ]),
  );
  const workspaceId = newId("ws");
  let passedFirst = 0;
  let passedAfterRegeneration = 0;
  const checks: Partial<Record<AngleCheck, number>> = {};
  const failures: Partial<Record<Exclude<AngleFlagReason, "check_failed">, number>> = {};
  for (const item of cases) {
    const writing = await writeAngle(
      runner,
      { workspaceId, correlationId: newId("cor") },
      evalContextOf(item),
    );
    if (writing.failure !== null) {
      failures[writing.failure] = (failures[writing.failure] ?? 0) + 1;
      continue;
    }
    const last = writing.attempts.at(-1);
    const failed = last === undefined ? [] : failedChecks(last.reading.failures);
    if (last !== undefined && failed.length === 0) {
      if (last.attempt === 1) passedFirst += 1;
      else passedAfterRegeneration += 1;
    }
    for (const check of failed) checks[check] = (checks[check] ?? 0) + 1;
  }
  return {
    problems: angleCaseProblems(cases),
    checker: scoreAngleChecks(cases, found),
    writing: {
      total: cases.length,
      passedFirst,
      passedAfterRegeneration,
      flagged: cases.length - passedFirst - passedAfterRegeneration,
      failedChecks: checks,
      failures,
    },
  };
}
