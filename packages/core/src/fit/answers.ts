/**
 * The fit worked out from a research form's checked answers (CR-185), with
 * no judgement of its own: anything that rules the company out rejects it, everything it
 * must have needs a yes, and each buying signal adds points. The same
 * answers always give the same result, whoever did the research.
 */
import { FIT_SCORE_MAX, FIT_SIGNAL_POINTS } from "../constants/index.ts";
import type { ResearchVerdicts, RuleAnswer } from "../tasks/research-form.ts";
import type { FitTurnAwayRule } from "./rules.ts";

export type AnswersVerdict =
  | { readonly status: "rejected"; readonly rule: FitTurnAwayRule; readonly reason: string }
  | {
      readonly status: "accepted";
      readonly score: number;
      readonly reason: string;
    };

const shown = ({ rule, quote }: RuleAnswer) =>
  quote === null ? `${rule}.` : `${rule}: “${quote}”.`;

const rulesOf = (answers: readonly RuleAnswer[]) => answers.map(({ rule }) => rule).join("; ");

/** What must be there and nobody knows whether it is. */
export const unknownMustHaves = ({ mustHaves }: ResearchVerdicts): readonly RuleAnswer[] =>
  mustHaves.filter(({ answer }) => answer === null);

/** Where the answers put the company; a must-have still unknown was let through by a person. */
export function fitFromAnswers(verdicts: ResearchVerdicts, threshold: number): AnswersVerdict {
  const out = verdicts.ruledOut.find(({ answer }) => answer === true);
  if (out !== undefined)
    return { status: "rejected", rule: "disqualifier", reason: `Ruled out: ${shown(out)}` };
  const without = verdicts.mustHaves.find(({ answer }) => answer === false);
  if (without !== undefined)
    return { status: "rejected", rule: "must_have", reason: `Does not have: ${shown(without)}` };
  const has = verdicts.mustHaves.filter(({ answer }) => answer === true);
  const unknown = unknownMustHaves(verdicts);
  const signals = verdicts.signals.filter(({ answer }) => answer === true);
  const lines = [
    has.length === 0 ? "Nothing rules it out." : `Has what it must: ${rulesOf(has)}.`,
    unknown.length === 0 ? null : `A person let it through without knowing: ${rulesOf(unknown)}.`,
    signals.length === 0 ? null : `Signals: ${rulesOf(signals)}.`,
  ];
  return {
    status: "accepted",
    score: Math.min(FIT_SCORE_MAX, threshold + signals.length * FIT_SIGNAL_POINTS),
    reason: lines.filter((line) => line !== null).join(" "),
  };
}
