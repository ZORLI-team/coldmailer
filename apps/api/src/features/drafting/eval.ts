/**
 * Scoring the draft checker on a labelled set (CL-AI-05): each case is a
 * draft against a context, labelled with the checks it should fail (none
 * for a clean draft). The owner's real cases in `data/eval/drafting/` are
 * used when present, otherwise the synthetic set in
 * `data/eval/synthetic/drafting/` (D-022: a synthetic set never satisfies
 * a gate on its own). A set needs DRAFT_CHECK_EVAL_MIN_CASES cases, both
 * clean and failing ones; the checker must judge DRAFT_CHECK_EVAL_ACCURACY_MIN
 * of them exactly right.
 */
import { DRAFT_CHECK_EVAL_ACCURACY_MIN, DRAFT_CHECK_EVAL_MIN_CASES } from "@ce/core/constants";
import { parseWith } from "@ce/core/validation";
import { z } from "zod";
import { DRAFT_CHECKS, type DraftCheck } from "./events.ts";

/** A draft as a case writes it (`DraftAnswer`). */
const answerSchema = z.object({
  body: z.string().min(1),
  claims: z.array(
    z.object({
      text: z.string().min(1),
      about: z.enum(["prospect", "product"]),
      sources: z.array(z.string()),
    }),
  ),
});

const triageOverride = z.object({
  intent: z.string(),
  summary: z.string().nullable(),
  questions: z.array(z.string()),
  proposedTimes: z.array(z.string()),
});

export const evalCaseSchema = z.object({
  id: z.string().min(1),
  synthetic: z.boolean().optional(),
  kind: z.string().min(1),
  note: z.string().optional(),
  /** The draft, over a clean draft's fields. */
  answer: answerSchema.partial(),
  /** The checks it should fail; empty for a clean draft. */
  expect: z.array(z.enum(DRAFT_CHECKS)),
  /** Changes to the base context, layer by layer. */
  context: z
    .object({
      rules: z
        .object({
          mode: z.enum(["full", "short"]),
          maxWords: z.number().int().positive(),
          intent: z.string(),
          language: z.string().nullable(),
        })
        .partial()
        .optional(),
      triage: triageOverride.optional(),
      offer: z
        .object({
          pricingPublished: z.boolean().optional(),
          extraFacts: z
            .array(
              z.object({
                kind: z.enum(["value_prop", "proof_point", "pricing"]),
                text: z.string(),
              }),
            )
            .optional(),
        })
        .optional(),
      company: z.object({ evidenceKept: z.number().int().nonnegative() }).optional(),
    })
    .optional(),
});
export type EvalCase = z.output<typeof evalCaseSchema>;

/** The cases of a JSON Lines file, one per non-blank line. */
export function parseEvalCases(text: string, file: string): EvalCase[] {
  return text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line, at) =>
      parseWith(evalCaseSchema, JSON.parse(line), { source: `${file} line ${String(at + 1)}` }),
    );
}

export interface CheckEvalScore {
  readonly total: number;
  readonly correct: number;
  readonly accuracy: number;
  /** Failing cases with every expected check caught, of the failing cases. */
  readonly caught: { total: number; correct: number };
  /** Clean cases that passed, of the clean cases. */
  readonly clean: { total: number; correct: number };
  readonly misses: readonly { id: string; expected: DraftCheck[]; got: DraftCheck[] }[];
  readonly problems: readonly string[];
  readonly passed: boolean;
}

/** What makes a set unusable: too few cases, no clean or no failing ones, repeated ids. */
export function caseProblems(cases: readonly EvalCase[]): string[] {
  const problems: string[] = [];
  if (cases.length < DRAFT_CHECK_EVAL_MIN_CASES)
    problems.push(
      `${String(cases.length)} cases, fewer than ${String(DRAFT_CHECK_EVAL_MIN_CASES)}`,
    );
  if (!cases.some((each) => each.expect.length === 0)) problems.push("no clean drafts");
  if (!cases.some((each) => each.expect.length > 0)) problems.push("no failing drafts");
  if (new Set(cases.map((each) => each.id)).size !== cases.length)
    problems.push("ids are not unique");
  return problems;
}

/** Scores the checks found per case against the labels: right when the two sets are equal. */
export function scoreChecks(
  cases: readonly EvalCase[],
  found: ReadonlyMap<string, readonly DraftCheck[]>,
): CheckEvalScore {
  const caught = { total: 0, correct: 0 };
  const clean = { total: 0, correct: 0 };
  const misses: { id: string; expected: DraftCheck[]; got: DraftCheck[] }[] = [];
  let correct = 0;
  for (const each of cases) {
    const got = [...new Set(found.get(each.id) ?? [])].sort();
    const expected = [...new Set(each.expect)].sort();
    const right =
      got.length === expected.length && got.every((check, at) => check === expected[at]);
    const bucket = expected.length === 0 ? clean : caught;
    bucket.total += 1;
    if (expected.length === 0 ? got.length === 0 : expected.every((check) => got.includes(check)))
      bucket.correct += 1;
    if (right) correct += 1;
    else misses.push({ id: each.id, expected, got });
  }
  const problems = caseProblems(cases);
  const accuracy = cases.length === 0 ? 0 : correct / cases.length;
  return {
    total: cases.length,
    correct,
    accuracy,
    caught,
    clean,
    misses,
    problems,
    passed: problems.length === 0 && accuracy >= DRAFT_CHECK_EVAL_ACCURACY_MIN,
  };
}
