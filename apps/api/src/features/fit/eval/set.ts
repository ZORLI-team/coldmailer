/**
 * The fit evaluation set (CL-AI-05, F-038): named personas and labelled
 * companies, each with what an import named and what research wrote, and
 * whether it fits (and, when labelled, the hard rule that should turn it
 * away). `pnpm verify` scores the synthetic set in
 * `data/eval/synthetic/fit/` with a stand-in for the model; the owner's real
 * set in `data/eval/fit/` (same format) is scored with the real model by
 * `pnpm eval:real`. A set needs FIT_EVAL_MIN_COMPANIES companies and
 * FIT_EVAL_MIN_PER_KIND that fit and that do not; accept or reject must be
 * right for FIT_EVAL_ACCURACY_MIN of them.
 */
import {
  FIT_EVAL_ACCURACY_MIN,
  FIT_EVAL_MIN_COMPANIES,
  FIT_EVAL_MIN_PER_KIND,
  FIT_THRESHOLD_DEFAULT,
} from "@ce/core/constants";
import { FIT_RULES, isFitScore, type FitRule, type FitTurnAwayRule } from "@ce/core/fit";
import { parseWith } from "@ce/core/validation";
import { z } from "zod";

const words = z.array(z.string().min(1)).default([]);
const count = z.number().int().nonnegative().nullable().default(null);

export const evalPersonaSchema = z.strictObject({
  name: z.string().min(1),
  industries: words,
  employeesMin: count,
  employeesMax: count,
  locations: words,
  signals: words,
  keywords: words,
  negatives: words,
  pains: words,
  disqualifiers: words,
  /** Site signal rules by code (CR-141). */
  siteSignals: z.strictObject({ required: words, excluded: words, boosted: words }).optional(),
  threshold: z.number().refine(isFitScore).default(FIT_THRESHOLD_DEFAULT),
});
export type EvalPersona = z.output<typeof evalPersonaSchema>;

export const evalPersonasSchema = z.record(z.string().min(1), evalPersonaSchema);

const text = z.string().min(1).nullable().default(null);

export const fitCaseSchema = z.strictObject({
  id: z.string().min(1),
  synthetic: z.boolean().optional(),
  note: z.string().optional(),
  /** The key of a persona in the set's `personas.json`. */
  persona: z.string().min(1),
  company: z.strictObject({
    name: z.string().min(1),
    domain: z.string().min(1),
    employees: count,
    industry: text,
    location: text,
    brief: z.string().min(1),
    facts: z
      .strictObject({
        whatTheyDo: text,
        whoTheyServe: text,
        teamSize: text,
        locations: words,
        hiring: words,
        tools: words,
        signals: words,
      })
      .optional(),
    /** What research's read of its pages saw (CR-141): codes seen and not, over the pages read. */
    siteSignals: z
      .strictObject({
        present: words,
        absent: words,
        pagesChecked: z.number().int().positive(),
      })
      .optional(),
  }),
  expect: z.strictObject({
    fit: z.boolean(),
    /** The hard rule that should turn it away; leave it out to check only accept or reject. */
    rule: z.enum(FIT_RULES).nullable().optional(),
  }),
});
export type FitCase = z.output<typeof fitCaseSchema>;

export interface FitOutcome {
  readonly id: string;
  readonly status: "accepted" | "rejected" | "unscored";
  readonly rule: FitTurnAwayRule | null;
  readonly score: number | null;
  /** Whether the model was asked. */
  readonly modelCalls: number;
}

export interface FitEvalScore {
  readonly total: number;
  readonly correct: number;
  readonly accuracy: number;
  readonly unscored: number;
  /** Labelled rule cases turned away by that rule, of those labelled with one. */
  readonly rules: { total: number; correct: number };
  readonly misses: readonly { id: string; expected: string; got: string }[];
  readonly problems: readonly string[];
  readonly passed: boolean;
}

/** The cases of a JSON Lines file, one per non-blank line. */
export function parseFitCases(text: string, file: string): FitCase[] {
  return text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line, at) =>
      parseWith(fitCaseSchema, JSON.parse(line), { source: `${file} line ${String(at + 1)}` }),
    );
}

export function parsePersonas(text: string, file: string): Record<string, EvalPersona> {
  return parseWith(evalPersonasSchema, JSON.parse(text), { source: file });
}

/** What makes a set unusable: too few companies or of one kind, unknown personas, repeated ids. */
export function fitSetProblems(
  cases: readonly FitCase[],
  personas: Readonly<Record<string, EvalPersona>>,
): string[] {
  const problems: string[] = [];
  if (cases.length < FIT_EVAL_MIN_COMPANIES)
    problems.push(
      `${String(cases.length)} companies, fewer than ${String(FIT_EVAL_MIN_COMPANIES)}`,
    );
  for (const [kind, fit] of [
    ["fitting", true],
    ["not fitting", false],
  ] as const) {
    const found = cases.filter((each) => each.expect.fit === fit).length;
    if (found < FIT_EVAL_MIN_PER_KIND)
      problems.push(
        `${kind}: ${String(found)} companies, fewer than ${String(FIT_EVAL_MIN_PER_KIND)}`,
      );
  }
  const unknown = [...new Set(cases.map((each) => each.persona))].filter(
    (key) => personas[key] === undefined,
  );
  if (unknown.length > 0) problems.push(`unknown personas: ${unknown.join(", ")}`);
  if (new Set(cases.map((each) => each.id)).size !== cases.length)
    problems.push("ids are not unique");
  return problems;
}

const label = (fit: boolean, rule: FitRule | null | undefined) =>
  `${fit ? "accepted" : "rejected"}${rule == null ? "" : ` (${rule})`}`;

/** Scores outcomes against the labels: accept or reject, and the rule when one is labelled. */
export function scoreFitSet(
  cases: readonly FitCase[],
  personas: Readonly<Record<string, EvalPersona>>,
  outcomes: readonly FitOutcome[],
): FitEvalScore {
  const byId = new Map(outcomes.map((outcome) => [outcome.id, outcome]));
  const rules = { total: 0, correct: 0 };
  const misses: { id: string; expected: string; got: string }[] = [];
  let correct = 0;
  let unscored = 0;
  for (const each of cases) {
    const outcome = byId.get(each.id);
    if (outcome?.status === "unscored") unscored += 1;
    const accepted = outcome?.status === "accepted";
    const ruleRight = each.expect.rule === undefined || outcome?.rule === each.expect.rule;
    if (each.expect.rule != null) {
      rules.total += 1;
      if (outcome?.rule === each.expect.rule) rules.correct += 1;
    }
    if (outcome !== undefined && accepted === each.expect.fit && ruleRight) correct += 1;
    else
      misses.push({
        id: each.id,
        expected: label(each.expect.fit, each.expect.rule),
        got:
          outcome === undefined
            ? "nothing"
            : `${outcome.status}${outcome.rule === null ? "" : ` (${outcome.rule})`}`,
      });
  }
  const problems = fitSetProblems(cases, personas);
  const accuracy = cases.length === 0 ? 0 : correct / cases.length;
  return {
    total: cases.length,
    correct,
    accuracy,
    unscored,
    rules,
    misses,
    problems,
    passed: problems.length === 0 && accuracy >= FIT_EVAL_ACCURACY_MIN,
  };
}
