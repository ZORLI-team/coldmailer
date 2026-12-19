/**
 * Commitments the fixed rules missed (CR-131): the workspace's model reads
 * a message we sent, through the model runner only (CL-AI-01), as task
 * `triage` (reading mail) with the prompt's version (CL-AI-02). Its answer
 * is a strict JSON object checked with `suggestionAnswerSchema`, asked
 * again once when invalid, then a failure (CL-AI-03). What it answers is
 * then narrowed (`narrowSuggestions`): only sentences the message really
 * contains, never a question, never what the rules already read in it, never what the
 * company's account already holds or was already suggested, each once,
 * at most COMMITMENT_SUGGESTIONS_PER_MESSAGE_MAX. A missing model, a spend
 * cap or an answer still invalid after the retry is no suggestion at all,
 * answered as `skipped` with the reason, never an error.
 */
import {
  COMMITMENT_SUGGESTION_MESSAGE_MAX_CHARACTERS,
  COMMITMENT_SUGGESTIONS_PER_MESSAGE_MAX,
  COMMITMENT_TEXT_MAX_CHARACTERS,
} from "@ce/core/constants";
import { isAppError } from "@ce/core/errors";
import { MODEL_ERRORS } from "@ce/core/models";
import type { CommitmentKind, CommitmentValue } from "@ce/db";
import { z } from "zod";
import type { ModelCall, ModelRunner } from "../models/index.ts";
import { commitmentKey, valueKey, type ParsedCommitment } from "./parse.ts";
import {
  SUGGEST_PROMPT_VERSION,
  SUGGEST_SYSTEM,
  suggestUserMessage,
} from "./prompts/suggest-v1.ts";

const KINDS = ["price", "discount", "term", "promise", "next_step"] as const;
const TERMS = ["payment_days", "trial_days", "contract_months", "price_lock_months"] as const;

/** A commitment's figure, as the model may state it. */
export const suggestedValueSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("price"),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .describe("An ISO 4217 code such as USD."),
    amount: z.number().positive(),
    period: z.string().min(1).nullable(),
  }),
  z.strictObject({ type: z.literal("discount"), percent: z.number().positive().max(100) }),
  z.strictObject({
    type: z.literal("term"),
    term: z.enum(TERMS),
    amount: z.number().int().positive(),
  }),
]) satisfies z.ZodType<CommitmentValue>;

export const suggestionAnswerSchema = z.strictObject({
  commitments: z.array(
    z.strictObject({
      kind: z.enum(KINDS),
      text: z.string().trim().min(1).max(COMMITMENT_TEXT_MAX_CHARACTERS),
      value: suggestedValueSchema.nullable(),
    }),
  ),
});
export type SuggestionAnswer = z.output<typeof suggestionAnswerSchema>;

/** One commitment worth a person's look. */
export interface Suggestion {
  readonly kind: CommitmentKind;
  readonly text: string;
  readonly value: CommitmentValue | null;
  /** Identifies it within its message: its kind and words. */
  readonly key: string;
}

/** What is already known about the company: recorded commitments and earlier suggestions. */
export interface Known {
  readonly text: string;
  readonly value: CommitmentValue | null;
}

export type SuggestOutcome =
  | { readonly kind: "suggested"; readonly suggestions: readonly Suggestion[] }
  | { readonly kind: "skipped"; readonly reason: "no_model" | "spend_cap" | "invalid_output" };

export type SuggestCall = Omit<ModelCall, "task" | "promptVersion">;

export interface SuggestInput {
  readonly subject: string;
  readonly text: string;
  /** What the fixed rules read in this message (`commitmentsIn`). */
  readonly ruled: readonly ParsedCommitment[];
  /** The company's commitments and earlier suggestions, kept or not. */
  readonly known: readonly Known[];
}

/** Lower case, with quotes, dashes and runs of spaces folded: how two sentences compare. */
export function foldText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/[.!;:,\s]+$/, "")
    .trim();
}

function sameWords(a: string, b: string): boolean {
  const [x, y] = [foldText(a), foldText(b)];
  return x !== "" && y !== "" && (x === y || x.includes(y) || y.includes(x));
}

function fits(kind: CommitmentKind, value: CommitmentValue | null): CommitmentValue | null {
  if (value === null) return null;
  const expected = kind === "price" || kind === "discount" || kind === "term" ? kind : null;
  return value.type === expected ? value : null;
}

/**
 * The answer narrowed to what is worth a person's look: in the message as
 * written, not read by the rules, not already known, each once, at most
 * COMMITMENT_SUGGESTIONS_PER_MESSAGE_MAX.
 */
export function narrowSuggestions(answer: SuggestionAnswer, input: SuggestInput): Suggestion[] {
  const message = foldText(input.text);
  const ruledKeys = new Set(
    input.ruled.flatMap((each) => (each.value === null ? [] : [valueKey(each.value)])),
  );
  const knownKeys = new Set(
    input.known.flatMap((each) => (each.value === null ? [] : [valueKey(each.value)])),
  );
  const kept: Suggestion[] = [];
  for (const item of answer.commitments) {
    const text = item.text.trim();
    const folded = foldText(text);
    const value = fits(item.kind, item.value);
    const key = value === null ? null : valueKey(value);
    if (folded === "" || !message.includes(folded) || text.endsWith("?")) continue;
    if (input.ruled.some((each) => sameWords(each.text, text))) continue;
    if (key !== null && (ruledKeys.has(key) || knownKeys.has(key))) continue;
    if (input.known.some((each) => sameWords(each.text, text))) continue;
    if (kept.some((each) => sameWords(each.text, text))) continue;
    kept.push({ kind: item.kind, text, value, key: commitmentKey(item.kind, folded) });
  }
  return kept.slice(0, COMMITMENT_SUGGESTIONS_PER_MESSAGE_MAX);
}

/** What the prompt lists as already recorded: the rules' reading, then the account's. */
function recordedOf(input: SuggestInput): string[] {
  return [...input.ruled.map((each) => each.text), ...input.known.map((each) => each.text)];
}

/** Asks the model; a permanent model failure is `skipped`, a retryable one thrown. */
export async function suggestCommitments(
  runner: ModelRunner,
  call: SuggestCall,
  input: SuggestInput,
): Promise<SuggestOutcome> {
  const text = input.text.slice(0, COMMITMENT_SUGGESTION_MESSAGE_MAX_CHARACTERS);
  try {
    const answer = await runner.structured(
      { ...call, task: "triage", promptVersion: SUGGEST_PROMPT_VERSION },
      {
        messages: [
          { role: "system", content: SUGGEST_SYSTEM },
          {
            role: "user",
            content: suggestUserMessage({
              subject: input.subject,
              text,
              recorded: recordedOf(input),
            }),
          },
        ],
        schemaName: "commitment_suggestions",
        schema: suggestionAnswerSchema,
        temperature: 0,
      },
    );
    return { kind: "suggested", suggestions: narrowSuggestions(answer.value, { ...input, text }) };
  } catch (error) {
    if (!isAppError(error) || error.kind !== "permanent") throw error;
    if (error.code === MODEL_ERRORS.invalidOutput.code)
      return { kind: "skipped", reason: "invalid_output" };
    if (error.code === MODEL_ERRORS.spendCapReached.code)
      return { kind: "skipped", reason: "spend_cap" };
    return { kind: "skipped", reason: "no_model" };
  }
}

export { SUGGEST_PROMPT_VERSION };
