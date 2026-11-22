/**
 * The drafting part of `pnpm eval:real` (CR-054), on the owner's labelled
 * cases (`data/eval/drafting/*.jsonl`, the checks format):
 *
 * - the checker: each labelled draft is checked against its context, and
 *   must fail exactly the labelled checks (`scoreChecks`, as `pnpm verify`
 *   scores the synthetic set; the checker is code, so no model is asked);
 * - the real model: for each case's context, the model drafts a reply with
 *   drafting's own prompt, checks and one regeneration (`generateDraft`),
 *   and the result counts drafts that pass on the first try, after the
 *   regeneration, or not at all (they would wait for a person's input).
 */
import { newId } from "@ce/core/ids";
import { checkDraft, failedChecks } from "../../../drafting/check/checker.ts";
import {
  caseProblems,
  scoreChecks,
  type CheckEvalScore,
  type EvalCase,
} from "../../../drafting/eval.ts";
import type { DraftCheck } from "../../../drafting/events.ts";
import { cleanAnswer } from "../../../drafting/fixtures/context.ts";
import { generateDraft } from "../../../drafting/generate.ts";
import type { ModelRunner } from "../../../models/index.ts";
import { draftingContextOf } from "../drafting-context.ts";

export interface GenerationTally {
  readonly total: number;
  readonly passedFirst: number;
  readonly passedAfterRegeneration: number;
  readonly needsInput: number;
  /** How often each check failed on the last try. */
  readonly failedChecks: Readonly<Partial<Record<DraftCheck, number>>>;
}

export interface DraftingResult {
  readonly problems: readonly string[];
  readonly checker: CheckEvalScore;
  readonly generation: GenerationTally;
}

export async function evaluateDrafting(
  runner: ModelRunner,
  cases: readonly EvalCase[],
): Promise<DraftingResult> {
  const found = new Map(
    cases.map((item) => [
      item.id,
      failedChecks(checkDraft({ ...cleanAnswer(), ...item.answer }, draftingContextOf(item))),
    ]),
  );
  const workspaceId = newId("ws");
  let passedFirst = 0;
  let passedAfterRegeneration = 0;
  const checks: Partial<Record<DraftCheck, number>> = {};
  for (const item of cases) {
    const generation = await generateDraft(
      runner,
      { workspaceId, correlationId: newId("cor") },
      draftingContextOf(item),
    );
    const last = generation.attempts.at(-1);
    const failures = last === undefined ? [] : failedChecks(last.failures);
    if (generation.failure === null && last !== undefined && failures.length === 0) {
      if (last.attempt === 1) passedFirst += 1;
      else passedAfterRegeneration += 1;
    }
    for (const check of failures) checks[check] = (checks[check] ?? 0) + 1;
  }
  return {
    problems: caseProblems(cases),
    checker: scoreChecks(cases, found),
    generation: {
      total: cases.length,
      passedFirst,
      passedAfterRegeneration,
      needsInput: cases.length - passedFirst - passedAfterRegeneration,
      failedChecks: checks,
    },
  };
}
