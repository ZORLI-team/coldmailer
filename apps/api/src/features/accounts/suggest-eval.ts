/**
 * Scoring suggested commitments on a labelled set (CL-AI-05, CR-131): each
 * case is a message we sent, what the account already knows, the model's
 * answer and the suggestions that should come out (none when nothing new
 * is committed). Offline (`pnpm verify`, the synthetic set in
 * `data/eval/synthetic/accounts/`) the model's answer is scripted, so the
 * floor guards the pipeline around the model (the prompt's schema, what the
 * rules read, what is known, the narrowing), not a real model; `pnpm
 * eval:real` scores the owner's set in `data/eval/accounts/` with the real
 * model (CR-133). A set needs
 * COMMITMENT_SUGGESTION_EVAL_MIN_CASES cases, both empty and not; the
 * pipeline must get COMMITMENT_SUGGESTION_EVAL_ACCURACY_MIN of them exactly
 * right.
 */
import {
  COMMITMENT_SUGGESTION_EVAL_ACCURACY_MIN,
  COMMITMENT_SUGGESTION_EVAL_MIN_CASES,
} from "@ce/core/constants";
import { parseWith } from "@ce/core/validation";
import { z } from "zod";
import { suggestedValueSchema, suggestionAnswerSchema, type Suggestion } from "./suggest.ts";

const KINDS = ["price", "discount", "term", "promise", "next_step"] as const;

export const suggestEvalCaseSchema = z.object({
  id: z.string().min(1),
  synthetic: z.boolean().optional(),
  kind: z.string().min(1),
  note: z.string().optional(),
  message: z.string(),
  recorded: z
    .array(z.object({ text: z.string(), value: suggestedValueSchema.nullable() }))
    .optional(),
  /** The model's scripted answer. */
  answer: suggestionAnswerSchema.shape.commitments,
  expect: z.array(z.object({ kind: z.enum(KINDS), text: z.string() })),
});
export type SuggestEvalCase = z.output<typeof suggestEvalCaseSchema>;

/**
 * A case for a real model (`pnpm eval:real`, CR-133): the owner's set in
 * `data/eval/accounts/` has no scripted answer; one a synthetic case carries
 * is ignored there.
 */
export const realSuggestCaseSchema = suggestEvalCaseSchema.extend({
  answer: suggestEvalCaseSchema.shape.answer.optional(),
});
export type RealSuggestCase = z.output<typeof realSuggestCaseSchema>;

/** What scoring reads of a case: its id and the suggestions that should come out. */
export type LabelledSuggestCase = Pick<SuggestEvalCase, "id" | "expect">;

function parseLines<Schema extends z.ZodType>(
  schema: Schema,
  text: string,
  file: string,
): z.output<Schema>[] {
  return text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line, at) =>
      parseWith(schema, JSON.parse(line), {
        source: `${file} line ${String(at + 1)}`,
      }),
    );
}

export function parseSuggestCases(text: string, file: string): SuggestEvalCase[] {
  return parseLines(suggestEvalCaseSchema, text, file);
}

/** The owner's cases (or the synthetic ones read as theirs), with or without an answer. */
export function parseRealSuggestCases(text: string, file: string): RealSuggestCase[] {
  return parseLines(realSuggestCaseSchema, text, file);
}

/** What makes a set unusable: too few cases, none of a kind, repeated ids. */
export function suggestCaseProblems(cases: readonly LabelledSuggestCase[]): string[] {
  const problems: string[] = [];
  if (cases.length < COMMITMENT_SUGGESTION_EVAL_MIN_CASES)
    problems.push(
      `${String(cases.length)} cases, fewer than ${String(COMMITMENT_SUGGESTION_EVAL_MIN_CASES)}`,
    );
  if (!cases.some((each) => each.expect.length === 0)) problems.push("no cases with nothing new");
  if (!cases.some((each) => each.expect.length > 0)) problems.push("no cases with suggestions");
  if (new Set(cases.map((each) => each.id)).size !== cases.length)
    problems.push("ids are not unique");
  return problems;
}

export interface SuggestEvalScore {
  readonly total: number;
  readonly correct: number;
  readonly accuracy: number;
  readonly misses: readonly { id: string; expected: string[]; got: string[] }[];
  readonly passed: boolean;
}

const line = (each: { kind: string; text: string }) => `${each.kind}: ${each.text}`;

/** Right when the suggestions are exactly the expected ones, in order. */
export function scoreSuggestions(
  cases: readonly LabelledSuggestCase[],
  found: ReadonlyMap<string, readonly Suggestion[]>,
): SuggestEvalScore {
  const misses: { id: string; expected: string[]; got: string[] }[] = [];
  for (const each of cases) {
    const expected = each.expect.map(line);
    const got = (found.get(each.id) ?? []).map(line);
    if (expected.length !== got.length || expected.some((text, at) => text !== got[at]))
      misses.push({ id: each.id, expected, got });
  }
  const correct = cases.length - misses.length;
  const accuracy = cases.length === 0 ? 0 : correct / cases.length;
  return {
    total: cases.length,
    correct,
    accuracy,
    misses,
    passed:
      suggestCaseProblems(cases).length === 0 &&
      accuracy >= COMMITMENT_SUGGESTION_EVAL_ACCURACY_MIN,
  };
}
