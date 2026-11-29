/**
 * `pnpm eval:real` without its input and output (CR-052, CR-054, CR-075,
 * CR-133): the owner's sets as read from disk, scored for triage, drafting,
 * fit, angles and suggested commitments with one Workers AI model through the Workers AI adapter and the
 * evaluation runner. `main.ts` reads the files and the shell's settings and
 * prints the report; tests drive this with a fake binding.
 */
import { modelProviders, type WorkersAiBinding } from "@ce/adapters/models";
import { parseRealSuggestCases } from "../../../accounts/suggest-eval.ts";
import { parseAngleCases } from "../../../angles/eval.ts";
import { parseEvalCases } from "../../../drafting/eval.ts";
import { evaluateFitSet } from "../fit.ts";
import { providerRunner } from "../runner.ts";
import { fitSetProblems, parseFitCases, parsePersonas, scoreFitSet } from "../set.ts";
import { evaluateAngles } from "./angles.ts";
import { evaluateDrafting } from "./drafting.ts";
import type { RealResults } from "./report.ts";
import { evaluateSuggestions } from "./suggestions.ts";
import { evaluateTriage, parseReplies } from "./triage.ts";

export const REAL_PARTS = Object.freeze([
  "triage",
  "drafting",
  "fit",
  "angles",
  "suggestions",
] as const);
export type RealPart = (typeof REAL_PARTS)[number];

export interface SetFile {
  readonly file: string;
  readonly text: string;
}

export interface RealSets {
  readonly triage: readonly SetFile[];
  readonly drafting: readonly SetFile[];
  readonly fit: { readonly personas: SetFile | null; readonly companies: readonly SetFile[] };
  /** The angle cases; left out, as no set. */
  readonly angles?: readonly SetFile[];
  /** The suggested-commitment cases (CR-133); left out, as no set. */
  readonly suggestions?: readonly SetFile[];
}

export interface RealOptions {
  readonly model: string;
  readonly parts: ReadonlySet<RealPart>;
  /** At most this many cases of each set, or null for all. */
  readonly limit: number | null;
  /** The day the replies are taken to have arrived (`YYYY-MM-DD`). */
  readonly arrivedOn: string;
  readonly synthetic: boolean;
  readonly ranAt: string;
}

const first = <T>(items: readonly T[], limit: number | null) =>
  limit === null ? items : items.slice(0, limit);

export async function runRealEvaluation(
  binding: WorkersAiBinding,
  sets: RealSets,
  options: RealOptions,
): Promise<RealResults> {
  let calls = 0;
  const counted: WorkersAiBinding = {
    run(model, inputs, more) {
      calls += 1;
      return binding.run(model, inputs, more);
    },
  };
  const provider = modelProviders.create("workers-ai", {
    model: options.model,
    key: null,
    fetch: () => Promise.reject(new Error("the evaluation calls Workers AI through its binding")),
    gateway: null,
    binding: counted,
  });
  const runner = providerRunner(provider);
  const wanted = (part: RealPart, files: readonly SetFile[]) =>
    !options.parts.has(part) ? "skipped" : files.length === 0 ? "no set" : null;

  const triageFiles = wanted("triage", sets.triage);
  const triage =
    triageFiles ??
    (await evaluateTriage(
      runner,
      first(
        sets.triage.flatMap((each) => parseReplies(each.text, each.file)),
        options.limit,
      ),
      options.arrivedOn,
    ));
  const draftingFiles = wanted("drafting", sets.drafting);
  const drafting =
    draftingFiles ??
    (await evaluateDrafting(
      runner,
      first(
        sets.drafting.flatMap((each) => parseEvalCases(each.text, each.file)),
        options.limit,
      ),
    ));
  const fitFiles = wanted("fit", sets.fit.personas === null ? [] : sets.fit.companies);
  let fit: RealResults["fit"] = fitFiles ?? "no set";
  if (fitFiles === null && sets.fit.personas !== null) {
    const personas = parsePersonas(sets.fit.personas.text, sets.fit.personas.file);
    const cases = first(
      sets.fit.companies.flatMap((each) => parseFitCases(each.text, each.file)),
      options.limit,
    );
    const outcomes = await evaluateFitSet(runner, () => calls, cases, personas);
    fit = {
      problems: fitSetProblems(cases, personas),
      score: scoreFitSet(cases, personas, outcomes),
    };
  }
  const angleSets = sets.angles ?? [];
  const anglesFiles = wanted("angles", angleSets);
  const angles =
    anglesFiles ??
    (await evaluateAngles(
      runner,
      first(
        angleSets.flatMap((each) => parseAngleCases(each.text, each.file)),
        options.limit,
      ),
    ));
  const suggestionSets = sets.suggestions ?? [];
  const suggestionsFiles = wanted("suggestions", suggestionSets);
  const suggestions =
    suggestionsFiles ??
    (await evaluateSuggestions(
      runner,
      first(
        suggestionSets.flatMap((each) => parseRealSuggestCases(each.text, each.file)),
        options.limit,
      ),
    ));
  return {
    model: options.model,
    ranAt: options.ranAt,
    synthetic: options.synthetic,
    triage,
    drafting,
    fit,
    angles,
    suggestions,
    tally: runner.tally,
  };
}
