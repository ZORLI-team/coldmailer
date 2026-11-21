/**
 * Scoring the triage classifier on a labelled set (CL-AI-05; docs/
 * EVALUATION-DATA.md). The owner's real replies in `data/eval/triage/`
 * are used when present; otherwise the synthetic set in
 * `data/eval/synthetic/triage/` (D-022: a synthetic set can never satisfy a
 * gate on its own). A set needs TRIAGE_EVAL_MIN_REPLIES replies and
 * TRIAGE_EVAL_MIN_PER_INTENT of each intent; the intent must be right for
 * TRIAGE_EVAL_ACCURACY_MIN of them.
 */
import {
  TRIAGE_EVAL_ACCURACY_MIN,
  TRIAGE_EVAL_MIN_PER_INTENT,
  TRIAGE_EVAL_MIN_REPLIES,
} from "@ce/core/constants";
import { CLASSIFIER_INTENTS } from "./intents.ts";

export interface EvalLabel {
  readonly id: string;
  readonly intent: string;
  readonly return_date?: string | null | undefined;
  readonly referral_email?: string | null | undefined;
}

export interface EvalOutcome {
  readonly id: string;
  /** The intent triage labelled, or its best guess when it left the reply to a person. */
  readonly intent: string | null;
  readonly needsReview: boolean;
  readonly returnDate: string | null;
  readonly referralEmail: string | null;
}

export interface EvalScore {
  readonly total: number;
  readonly correct: number;
  readonly accuracy: number;
  readonly needsReview: number;
  readonly perIntent: Readonly<Record<string, { total: number; correct: number }>>;
  /** Labelled return dates and referral addresses read right, of those labelled. */
  readonly returnDates: { total: number; correct: number };
  readonly referrals: { total: number; correct: number };
  readonly misses: readonly { id: string; expected: string; got: string | null }[];
  readonly passed: boolean;
}

export type EvalSource = "real" | "synthetic";

/** Which set runs: the owner's real files when any exist, else the synthetic ones. */
export function pickEvalSet<File>(
  real: Readonly<Record<string, File>>,
  synthetic: Readonly<Record<string, File>>,
): { source: EvalSource; files: Readonly<Record<string, File>> } {
  return Object.keys(real).length > 0
    ? { source: "real", files: real }
    : { source: "synthetic", files: synthetic };
}

/** What makes a set too small to score: too few replies, or an intent with too few. */
export function setProblems(labels: readonly EvalLabel[]): string[] {
  const problems: string[] = [];
  if (labels.length < TRIAGE_EVAL_MIN_REPLIES)
    problems.push(`${labels.length} replies, fewer than ${TRIAGE_EVAL_MIN_REPLIES}`);
  for (const intent of CLASSIFIER_INTENTS) {
    const count = labels.filter((label) => label.intent === intent).length;
    if (count < TRIAGE_EVAL_MIN_PER_INTENT)
      problems.push(`${intent}: ${count} replies, fewer than ${TRIAGE_EVAL_MIN_PER_INTENT}`);
  }
  const ids = new Set(labels.map((label) => label.id));
  if (ids.size !== labels.length) problems.push("ids are not unique");
  return problems;
}

/** Scores outcomes against their labels. */
export function scoreTriage(
  labels: readonly EvalLabel[],
  outcomes: readonly EvalOutcome[],
): EvalScore {
  const byId = new Map(outcomes.map((outcome) => [outcome.id, outcome]));
  const perIntent: Record<string, { total: number; correct: number }> = {};
  const returnDates = { total: 0, correct: 0 };
  const referrals = { total: 0, correct: 0 };
  const misses: { id: string; expected: string; got: string | null }[] = [];
  let correct = 0;
  let needsReview = 0;
  for (const label of labels) {
    const outcome = byId.get(label.id);
    const got = outcome?.intent ?? null;
    const row = (perIntent[label.intent] ??= { total: 0, correct: 0 });
    row.total += 1;
    if (outcome?.needsReview === true) needsReview += 1;
    if (got === label.intent) {
      correct += 1;
      row.correct += 1;
    } else misses.push({ id: label.id, expected: label.intent, got });
    if (label.return_date != null) {
      returnDates.total += 1;
      if (outcome?.returnDate === label.return_date) returnDates.correct += 1;
    }
    if (label.referral_email != null) {
      referrals.total += 1;
      if (outcome?.referralEmail === label.referral_email.toLowerCase()) referrals.correct += 1;
    }
  }
  const accuracy = labels.length === 0 ? 0 : correct / labels.length;
  return {
    total: labels.length,
    correct,
    accuracy,
    needsReview,
    perIntent,
    returnDates,
    referrals,
    misses,
    passed: labels.length > 0 && accuracy >= TRIAGE_EVAL_ACCURACY_MIN,
  };
}
