// T-035: the draft checker's evaluation (CL-AI-05) runs in `pnpm verify`.
// Each labelled case is a draft against the base context with the case's
// changes; the checker must find exactly the labelled checks for
// DRAFT_CHECK_EVAL_ACCURACY_MIN of the cases. Since G1 (CR-054, T-049) the
// floor applies to the synthetic set only; the owner's real set
// (data/eval/drafting/*.jsonl) is scored by `pnpm eval:real`. The synthetic
// set also holds fabrications the checker cannot see (a claim left out of
// the claims list with no figure), so the floor is not met by labelling the
// set after the code.
import { DRAFT_CHECK_EVAL_ACCURACY_MIN } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { checkDraft, failedChecks } from "./check/checker.ts";
import { caseProblems, parseEvalCases, scoreChecks, type EvalCase } from "./eval.ts";
import type { DraftCheck } from "./events.ts";
import { draftingContextOf } from "../fit/eval/drafting-context.ts";
import { cleanAnswer } from "./fixtures/context.ts";

const SYNTHETIC = import.meta.glob<string>("../../../../../data/eval/synthetic/drafting/*.jsonl", {
  query: "?raw",
  import: "default",
  eager: true,
});

function casesOf(files: Readonly<Record<string, string>>): EvalCase[] {
  return Object.entries(files).flatMap(([file, text]) => parseEvalCases(text, file));
}

function found(cases: readonly EvalCase[]): Map<string, DraftCheck[]> {
  return new Map(
    cases.map((item) => [
      item.id,
      failedChecks(checkDraft({ ...cleanAnswer(), ...item.answer }, draftingContextOf(item))),
    ]),
  );
}

describe("draft checker evaluation", () => {
  it("CL-AI-05 AC-F029-2 the synthetic set reaches DRAFT_CHECK_EVAL_ACCURACY_MIN", () => {
    const cases = casesOf(SYNTHETIC);
    expect(cases.every((item) => item.synthetic === true)).toBe(true);
    const score = scoreChecks(cases, found(cases));
    expect(score.problems).toEqual([]);
    expect(score.accuracy, JSON.stringify(score.misses)).toBeGreaterThanOrEqual(
      DRAFT_CHECK_EVAL_ACCURACY_MIN,
    );
    expect(score.passed).toBe(true);
    // Clean drafts are never refused: a false alarm costs a regeneration and a person's time.
    expect(score.clean.correct).toBe(score.clean.total);
  });

  it("CL-AI-05 scores exact matches and refuses a set that is too small or one-sided", () => {
    const [clean, failing] = casesOf(SYNTHETIC).filter(
      (item, at, all) =>
        at === all.findIndex((each) => (each.expect.length === 0) === (item.expect.length === 0)),
    );
    if (clean === undefined || failing === undefined) throw new Error("the set needs both kinds");
    const score = scoreChecks([clean, failing], new Map([[failing.id, ["too_long"]]]));
    expect(score).toMatchObject({
      total: 2,
      correct: 1,
      clean: { total: 1, correct: 1 },
      passed: false,
    });
    expect(caseProblems([clean])).toEqual(["1 cases, fewer than 50", "no failing drafts"]);
    expect(caseProblems([failing, failing])).toContain("ids are not unique");
  });
});
