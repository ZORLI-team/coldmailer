/**
 * Commitments the fixed rules missed (CR-131), as an agent names them when
 * it reads the next reply (CR-186). They are narrowed here
 * (`narrowSuggestions`): only sentences the message really contains, never
 * a question, never what the rules already read in it, never what the
 * company's account already holds or was already suggested, each once, at
 * most COMMITMENT_SUGGESTIONS_PER_MESSAGE_MAX.
 */
import { COMMITMENT_SUGGESTIONS_PER_MESSAGE_MAX } from "@ce/core/constants";
import type { CommitmentKind, CommitmentValue } from "@ce/db";
import { commitmentKey, valueKey, type ParsedCommitment } from "./parse.ts";

/** The commitments an agent named, as it wrote them. */
export interface SuggestionAnswer {
  readonly commitments: readonly {
    readonly kind: CommitmentKind;
    readonly text: string;
    readonly value: CommitmentValue | null;
  }[];
}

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

export interface SuggestInput {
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
