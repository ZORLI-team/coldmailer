// T-035: the draft checker's evaluation (CL-AI-05) runs in `pnpm verify`.
// Each labelled case is a draft against the base context with the case's
// changes; the checker must find exactly the labelled checks for
// DRAFT_CHECK_EVAL_ACCURACY_MIN of the cases. The owner's real set
// (data/eval/drafting/*.jsonl) is used when present, else the synthetic
// one, which also holds fabrications the checker cannot see (a claim left
// out of the claims list with no figure), so the floor is not met by
// labelling the set after the code.
import { DRAFT_CHECK_EVAL_ACCURACY_MIN } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { checkDraft, failedChecks } from "./check/checker.ts";
import type { DraftingContext } from "./context/layers.ts";
import { caseProblems, parseEvalCases, scoreChecks, type EvalCase } from "./eval.ts";
import type { DraftCheck } from "./events.ts";
import { cleanAnswer, contextFixture } from "./fixtures/context.ts";

const REAL = import.meta.glob<string>("../../../../../data/eval/drafting/*.jsonl", {
  query: "?raw",
  import: "default",
  eager: true,
});
const SYNTHETIC = import.meta.glob<string>("../../../../../data/eval/synthetic/drafting/*.jsonl", {
  query: "?raw",
  import: "default",
  eager: true,
});

function casesOf(files: Readonly<Record<string, string>>): EvalCase[] {
  return Object.entries(files).flatMap(([file, text]) => parseEvalCases(text, file));
}

/** The base context with the case's changes. */
function contextOf(item: EvalCase): DraftingContext {
  const base = contextFixture();
  const changes = item.context;
  if (changes === undefined) return base;
  const offer = base.offer;
  const extra = changes.offer?.extraFacts ?? [];
  return {
    ...base,
    rules: { ...base.rules, ...changes.rules },
    triage:
      changes.triage === undefined
        ? base.triage
        : {
            ...changes.triage,
            questions: changes.triage.questions.map((text, at) => ({
              label: `Q${String(at + 1)}`,
              text,
            })),
          },
    offer:
      offer === null
        ? null
        : {
            ...offer,
            pricingPublished: changes.offer?.pricingPublished ?? offer.pricingPublished,
            facts: [
              ...offer.facts,
              ...extra.map((fact, at) => ({
                ...fact,
                label: `F${String(offer.facts.length + at + 1)}`,
                id: `extra-${String(at)}`,
              })),
            ],
          },
    company:
      base.company === null || changes.company === undefined
        ? base.company
        : {
            ...base.company,
            evidence: base.company.evidence.slice(0, changes.company.evidenceKept),
          },
  };
}

function found(cases: readonly EvalCase[]): Map<string, DraftCheck[]> {
  return new Map(
    cases.map((item) => [
      item.id,
      failedChecks(checkDraft({ ...cleanAnswer(), ...item.answer }, contextOf(item))),
    ]),
  );
}

describe("draft checker evaluation", () => {
  it("CL-AI-05 AC-F029-2 the labelled set reaches DRAFT_CHECK_EVAL_ACCURACY_MIN", () => {
    const real = casesOf(REAL);
    const cases = real.length > 0 ? real : casesOf(SYNTHETIC);
    if (real.length === 0) expect(cases.every((item) => item.synthetic === true)).toBe(true);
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
