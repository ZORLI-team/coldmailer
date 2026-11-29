/**
 * The suggested-commitments part of `pnpm eval:real` (CR-133), on the
 * owner's labelled cases (`data/eval/accounts/*.jsonl`, the format of the
 * synthetic set in `data/eval/synthetic/accounts/`, without `answer`): each
 * message we sent goes through the pipeline a sent message takes in the
 * Worker (CR-131): the fixed rules read it, the model reads it with the
 * versioned prompt `accounts.commitments.suggest.v1` and its strict schema
 * (asked again once when invalid), and the answer is narrowed. The result is
 * scored as `pnpm verify` scores the synthetic set (`scoreSuggestions`):
 * right when exactly the expected suggestions come out, in order. A
 * scripted `answer` a case carries is never used here.
 */
import { newId } from "@ce/core/ids";
import { commitmentsIn } from "../../../accounts/parse.ts";
import { suggestCommitments, type Suggestion } from "../../../accounts/suggest.ts";
import {
  scoreSuggestions,
  suggestCaseProblems,
  type RealSuggestCase,
  type SuggestEvalScore,
} from "../../../accounts/suggest-eval.ts";
import type { ModelRunner } from "../../../models/index.ts";

export type SuggestSkipReason = "no_model" | "spend_cap" | "invalid_output";

export interface SuggestionsResult {
  readonly problems: readonly string[];
  readonly score: SuggestEvalScore;
  /** Messages the model gave no usable answer for, by reason (scored as no suggestions). */
  readonly skipped: Readonly<Partial<Record<SuggestSkipReason, number>>>;
}

export async function evaluateSuggestions(
  runner: ModelRunner,
  cases: readonly RealSuggestCase[],
): Promise<SuggestionsResult> {
  const workspaceId = newId("ws");
  const found = new Map<string, readonly Suggestion[]>();
  const skipped: Partial<Record<SuggestSkipReason, number>> = {};
  for (const item of cases) {
    const outcome = await suggestCommitments(
      runner,
      { workspaceId, correlationId: newId("cor") },
      {
        subject: "Following up",
        text: item.message,
        ruled: commitmentsIn(item.message),
        known: item.recorded ?? [],
      },
    );
    if (outcome.kind === "suggested") found.set(item.id, outcome.suggestions);
    else skipped[outcome.reason] = (skipped[outcome.reason] ?? 0) + 1;
  }
  return {
    problems: suggestCaseProblems(cases),
    score: scoreSuggestions(cases, found),
    skipped,
  };
}
