/** The plain-text report of `pnpm eval:real`, for the gate notes (T-055). */
import type { FitEvalScore } from "../set.ts";
import type { RunnerTally } from "../runner.ts";
import type { AnglesResult } from "./angles.ts";
import type { DraftingResult } from "./drafting.ts";
import type { SuggestionsResult } from "./suggestions.ts";
import type { TriageResult } from "./triage.ts";

export interface RealResults {
  readonly model: string;
  readonly ranAt: string;
  readonly synthetic: boolean;
  readonly triage: TriageResult | "no set" | "skipped";
  readonly drafting: DraftingResult | "no set" | "skipped";
  readonly fit:
    { readonly problems: readonly string[]; readonly score: FitEvalScore } | "no set" | "skipped";
  readonly angles: AnglesResult | "no set" | "skipped";
  readonly suggestions: SuggestionsResult | "no set" | "skipped";
  readonly tally: RunnerTally;
}

const PERCENT = 100;
const pct = (part: number, whole: number) =>
  whole === 0 ? "n/a" : `${((part / whole) * PERCENT).toFixed(1)}%`;

const problemsOf = (problems: readonly string[]) =>
  problems.length === 0 ? [] : [`  Set problems: ${problems.join("; ")}`];

function triageLines(result: RealResults["triage"]): string[] {
  if (typeof result === "string") return [`Triage: ${result}`];
  const { score } = result;
  return [
    `Triage: ${String(score.correct)} of ${String(score.total)} intents right (${pct(score.correct, score.total)}), ${String(score.needsReview)} left for review`,
    `  Return dates ${String(score.returnDates.correct)}/${String(score.returnDates.total)}, referrals ${String(score.referrals.correct)}/${String(score.referrals.total)}`,
    ...Object.entries(score.perIntent).map(
      ([intent, row]) => `  ${intent}: ${String(row.correct)}/${String(row.total)}`,
    ),
    ...score.misses.map(
      (miss) => `  miss ${miss.id}: expected ${miss.expected}, got ${miss.got ?? "nothing"}`,
    ),
    ...problemsOf(result.problems),
  ];
}

function draftingLines(result: RealResults["drafting"]): string[] {
  if (typeof result === "string") return [`Drafting: ${result}`];
  const { checker, generation } = result;
  return [
    `Drafting checker: ${String(checker.correct)} of ${String(checker.total)} cases judged exactly (${pct(checker.correct, checker.total)}); clean drafts passed ${String(checker.clean.correct)}/${String(checker.clean.total)}`,
    `Drafting with the model: ${String(generation.passedFirst)} of ${String(generation.total)} passed every check first time, ${String(generation.passedAfterRegeneration)} after one regeneration, ${String(generation.needsInput)} would wait for a person`,
    ...Object.entries(generation.failedChecks).map(
      ([check, times]) => `  ${check}: failed ${String(times)} times`,
    ),
    ...checker.misses.map(
      (miss) =>
        `  checker miss ${miss.id}: expected [${miss.expected.join(", ")}], got [${miss.got.join(", ")}]`,
    ),
    ...problemsOf(result.problems),
  ];
}

function fitLines(result: RealResults["fit"]): string[] {
  if (typeof result === "string") return [`Fit: ${result}`];
  const { score } = result;
  return [
    `Fit: ${String(score.correct)} of ${String(score.total)} companies accepted or rejected right (${pct(score.correct, score.total)}), ${String(score.unscored)} unscored; hard rules ${String(score.rules.correct)}/${String(score.rules.total)}`,
    ...score.misses.map((miss) => `  miss ${miss.id}: expected ${miss.expected}, got ${miss.got}`),
    ...problemsOf(result.problems),
  ];
}

function anglesLines(result: RealResults["angles"]): string[] {
  if (typeof result === "string") return [`Angles: ${result}`];
  const { checker, writing } = result;
  return [
    `Angle checker: ${String(checker.correct)} of ${String(checker.total)} cases judged exactly (${pct(checker.correct, checker.total)}); clean answers passed ${String(checker.clean.correct)}/${String(checker.clean.total)}`,
    `First emails with the model: ${String(writing.passedFirst)} of ${String(writing.total)} passed every check first time, ${String(writing.passedAfterRegeneration)} after one regeneration, ${String(writing.flagged)} ended flagged`,
    ...Object.entries(writing.failedChecks).map(
      ([check, times]) => `  ${check}: failed ${String(times)} times`,
    ),
    ...Object.entries(writing.failures).map(
      ([reason, times]) => `  ${reason}: no answer ${String(times)} times`,
    ),
    ...checker.misses.map(
      (miss) =>
        `  checker miss ${miss.id}: expected [${miss.expected.join(", ")}], got [${miss.got.join(", ")}]`,
    ),
    ...problemsOf(result.problems),
  ];
}

function suggestionsLines(result: RealResults["suggestions"]): string[] {
  if (typeof result === "string") return [`Suggested commitments: ${result}`];
  const { score } = result;
  return [
    `Suggested commitments: ${String(score.correct)} of ${String(score.total)} sent messages gave exactly the expected suggestions (${pct(score.correct, score.total)})`,
    ...Object.entries(result.skipped).map(
      ([reason, times]) => `  ${reason}: no answer ${String(times)} times`,
    ),
    ...score.misses.map(
      (miss) =>
        `  miss ${miss.id}: expected [${miss.expected.join("; ")}], got [${miss.got.join("; ")}]`,
    ),
    ...problemsOf(result.problems),
  ];
}

export function reportText(results: RealResults): string {
  return [
    `Real-model evaluation, ${results.ranAt}, Workers AI model ${results.model}${results.synthetic ? " (synthetic sets: a smoke test, never a gate result)" : ""}`,
    "",
    ...triageLines(results.triage),
    "",
    ...draftingLines(results.drafting),
    "",
    ...fitLines(results.fit),
    "",
    ...anglesLines(results.angles),
    "",
    ...suggestionsLines(results.suggestions),
    "",
    `Model calls: ${String(results.tally.calls)} (${String(results.tally.invalid)} answers out of shape), tokens in ${String(results.tally.tokens.input)}, out ${String(results.tally.tokens.output)}`,
  ].join("\n");
}
