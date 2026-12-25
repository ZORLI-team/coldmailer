/**
 * A reply's text and the facts it states (docs/REFERENCE.md, Drafting
 * context), as an agent or a person wrote it: each claim names the labels
 * it rests on (E evidence, M a message, F an offer fact or approved answer,
 * R the result of a task). The checker reads it against the context.
 */
import type { DraftAnswerDetails } from "@ce/db";
import type { CheckFailure } from "./check/checker.ts";

export interface DraftClaim {
  readonly text: string;
  readonly about: "prospect" | "product";
  readonly sources: readonly string[];
}

export interface DraftAnswer {
  readonly body: string;
  readonly claims: readonly DraftClaim[];
}

/** A reply that was written, with the checks it fails and who wrote it. */
export interface CheckedAnswer {
  readonly answer: DraftAnswer;
  readonly failures: readonly CheckFailure[];
  /** `agent` or `person`. */
  readonly writer: string;
  /** `prompt_version` of its row: how it was written. */
  readonly promptVersion: string;
}

/** What a version row keeps beside the text; a person's own text states no claims. */
export function detailsOf(
  claims: readonly DraftClaim[] = [],
  sources: Readonly<Record<string, string>> = {},
): DraftAnswerDetails {
  const cited = new Set(claims.flatMap((claim) => claim.sources));
  return {
    language: null,
    nextStep: "",
    questions: [],
    claims: claims.map((claim) => ({ ...claim, sources: [...claim.sources] })),
    unanswerable: [],
    sources: Object.fromEntries(Object.entries(sources).filter(([key]) => cited.has(key))),
  };
}
