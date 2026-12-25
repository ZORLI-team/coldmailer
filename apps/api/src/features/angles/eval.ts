/**
 * Scoring the angle checker on a labelled set (CL-AI-05): each case is an
 * angle answer (a clean answer's fields, replaced by the case's) against
 * the base context with the case's changes, labelled with the checks it
 * should fail (none for a clean answer). `pnpm verify` scores the synthetic
 * set in `data/eval/synthetic/angles/` (D-022: a synthetic set never
 * satisfies a gate on its own). A set needs ANGLE_CHECK_EVAL_MIN_CASES
 * cases, both clean and failing ones; the checker must judge
 * ANGLE_CHECK_EVAL_ACCURACY_MIN of them exactly right.
 */
import { ANGLE_CHECK_EVAL_ACCURACY_MIN, ANGLE_CHECK_EVAL_MIN_CASES } from "@ce/core/constants";
import { parseWith } from "@ce/core/validation";
import { z } from "zod";
import { ANGLE_CHECKS, type AngleCheck } from "./events.ts";

/** An angle as a case writes it (`AngleAnswer`). */
const answerSchema = z.object({
  use_case: z.string().min(1),
  pain: z.string().min(1),
  slots: z.array(z.object({ name: z.string(), text: z.string() })),
  claims: z.array(
    z.object({
      text: z.string().min(1),
      about: z.enum(["prospect", "product"]),
      sources: z.array(z.object({ label: z.string(), quote: z.string() })),
    }),
  ),
});

export const angleEvalCaseSchema = z.object({
  id: z.string().min(1),
  synthetic: z.boolean().optional(),
  kind: z.string().min(1),
  note: z.string().optional(),
  /** The answer, over a clean answer's fields. */
  answer: answerSchema.partial(),
  /** The checks it should fail; empty for a clean answer. */
  expect: z.array(z.enum(ANGLE_CHECKS)),
  /** Changes to the base context. */
  context: z
    .object({
      maxWords: z.number().int().positive(),
      maxLinks: z.number().int().nonnegative(),
      /** False: the persona names no offer. */
      offer: z.boolean(),
      firstName: z.string().nullable(),
      /** True: the company, the contact and the sender have attributes set (CR-128). */
      attributes: z.boolean(),
    })
    .partial()
    .optional(),
});
export type AngleEvalCase = z.output<typeof angleEvalCaseSchema>;

/** The cases of a JSON Lines file, one per non-blank line. */
export function parseAngleCases(text: string, file: string): AngleEvalCase[] {
  return text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line, at) =>
      parseWith(angleEvalCaseSchema, JSON.parse(line), {
        source: `${file} line ${String(at + 1)}`,
      }),
    );
}

export interface AngleEvalScore {
  readonly total: number;
  readonly correct: number;
  readonly accuracy: number;
  /** Clean cases that passed, of the clean cases. */
  readonly clean: { total: number; correct: number };
  readonly misses: readonly { id: string; expected: AngleCheck[]; got: AngleCheck[] }[];
  readonly problems: readonly string[];
  readonly passed: boolean;
}

/** What makes a set unusable: too few cases, no clean or no failing ones, repeated ids. */
export function angleCaseProblems(cases: readonly AngleEvalCase[]): string[] {
  const problems: string[] = [];
  if (cases.length < ANGLE_CHECK_EVAL_MIN_CASES)
    problems.push(
      `${String(cases.length)} cases, fewer than ${String(ANGLE_CHECK_EVAL_MIN_CASES)}`,
    );
  if (!cases.some((each) => each.expect.length === 0)) problems.push("no clean answers");
  if (!cases.some((each) => each.expect.length > 0)) problems.push("no failing answers");
  if (new Set(cases.map((each) => each.id)).size !== cases.length)
    problems.push("ids are not unique");
  return problems;
}

/** Scores the checks found per case against the labels: right when the two sets are equal. */
export function scoreAngleChecks(
  cases: readonly AngleEvalCase[],
  found: ReadonlyMap<string, readonly AngleCheck[]>,
): AngleEvalScore {
  const clean = { total: 0, correct: 0 };
  const misses: { id: string; expected: AngleCheck[]; got: AngleCheck[] }[] = [];
  let correct = 0;
  for (const each of cases) {
    const got = [...new Set(found.get(each.id) ?? [])].sort();
    const expected = [...new Set(each.expect)].sort();
    const right =
      got.length === expected.length && got.every((check, at) => check === expected[at]);
    if (expected.length === 0) {
      clean.total += 1;
      if (got.length === 0) clean.correct += 1;
    }
    if (right) correct += 1;
    else misses.push({ id: each.id, expected, got });
  }
  const problems = angleCaseProblems(cases);
  const accuracy = cases.length === 0 ? 0 : correct / cases.length;
  return {
    total: cases.length,
    correct,
    accuracy,
    clean,
    misses,
    problems,
    passed: problems.length === 0 && accuracy >= ANGLE_CHECK_EVAL_ACCURACY_MIN,
  };
}
