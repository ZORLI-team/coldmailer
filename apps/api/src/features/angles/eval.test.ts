// T-051: the angle checker's evaluation (CL-AI-05) runs in `pnpm verify`.
// Each labelled case is an angle answer against the base context with the
// case's changes; the checker must find exactly the labelled checks for
// ANGLE_CHECK_EVAL_ACCURACY_MIN of the cases. The set is synthetic (D-022:
// it guards the code, never a gate on its own) and holds planted
// fabrications, including two the checker cannot see (an invented claim
// left out of the claims list, with no figure), so the floor is not met
// by labelling the set after the code.
import { ANGLE_CHECK_EVAL_ACCURACY_MIN } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { checkAngle, failedChecks } from "./check/checker.ts";
import { parseAngleCases, scoreAngleChecks, type AngleEvalCase } from "./eval.ts";
import type { AngleCheck } from "./events.ts";
import { cleanAngle, evalContextOf } from "./fixtures/context.ts";

const SYNTHETIC = import.meta.glob<string>("../../../../../data/eval/synthetic/angles/*.jsonl", {
  query: "?raw",
  import: "default",
  eager: true,
});

function casesOf(files: Readonly<Record<string, string>>): AngleEvalCase[] {
  return Object.entries(files).flatMap(([file, text]) => parseAngleCases(text, file));
}

function found(cases: readonly AngleEvalCase[]): Map<string, AngleCheck[]> {
  return new Map(
    cases.map((item) => [
      item.id,
      failedChecks(checkAngle({ ...cleanAngle(), ...item.answer }, evalContextOf(item)).failures),
    ]),
  );
}

describe("angle checker evaluation", () => {
  it("CL-AI-05 AC-F040-2 AC-F040-3 the synthetic set of planted fabrications reaches ANGLE_CHECK_EVAL_ACCURACY_MIN", () => {
    const cases = casesOf(SYNTHETIC);
    expect(cases.every((item) => item.synthetic === true)).toBe(true);
    const score = scoreAngleChecks(cases, found(cases));
    expect(score.problems).toEqual([]);
    expect(score.accuracy, JSON.stringify(score.misses)).toBeGreaterThanOrEqual(
      ANGLE_CHECK_EVAL_ACCURACY_MIN,
    );
    expect(score.passed).toBe(true);
    // Clean answers are never refused: a false alarm costs a regeneration and a person's time.
    expect(score.clean.correct).toBe(score.clean.total);
    // The misses are the fabrications code cannot see, labelled as such.
    expect(score.misses.map((miss) => miss.expected)).toEqual([
      ["claim_uncited"],
      ["claim_uncited"],
    ]);
  });

  it("CL-AI-05 scores exact matches and refuses a set that is too small or one-sided", () => {
    const cases = casesOf(SYNTHETIC);
    const clean = cases.find((item) => item.expect.length === 0);
    const failing = cases.find((item) => item.expect.length > 0);
    if (clean === undefined || failing === undefined) throw new Error("the set needs both kinds");
    const score = scoreAngleChecks([clean, failing], new Map([[failing.id, ["too_many_links"]]]));
    expect(score).toMatchObject({ total: 2, correct: 1, accuracy: 0.5, passed: false });
    expect(score.problems).toEqual(["2 cases, fewer than 40"]);
    expect(scoreAngleChecks([clean], new Map()).problems).toContain("no failing answers");
    expect(scoreAngleChecks([failing, failing], new Map()).problems).toEqual([
      "2 cases, fewer than 40",
      "no clean answers",
      "ids are not unique",
    ]);
    expect(() => parseAngleCases('{"id": "x"}', "bad.jsonl")).toThrow();
  });
});
