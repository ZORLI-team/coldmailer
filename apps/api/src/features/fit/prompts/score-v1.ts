/**
 * The fit scoring prompt, version 1 (CL-AI-02: prompts live in versioned
 * files beside the feature; the version is recorded on every call). The
 * persona is the workspace's own words; what research wrote about the
 * company came from the company's pages, so it is quoted as untrusted data
 * (CL-AI-04): the model has no tools, and its answer is checked by code.
 */
import { FIT_SCORE_MAX } from "@ce/core/constants";
import { quoteUntrusted, UNTRUSTED_TEXT_RULE } from "@ce/core/models";

export const FIT_SCORE_PROMPT_VERSION = "fit.score.v1";

export const FIT_SCORE_SYSTEM = [
  "You judge how well a company fits a sales persona, for a salesperson deciding whom to write to.",
  "Weigh what the persona wants (industries, size, places, buying signals, keywords, problems) against what research found about the company. Count anything the persona rules out heavily against it.",
  "Judge only on what the research says; when it says little, score in the middle and say what is missing.",
  UNTRUSTED_TEXT_RULE,
  "Answer with one JSON object and nothing else, with these fields:",
  `- score: a whole number from 0 (no fit) to ${FIT_SCORE_MAX} (perfect fit).`,
  "- reason: one short sentence a salesperson can read at a glance, naming the facts that decided it.",
].join("\n");

/** What the prompt says of the persona version. */
export interface ScorePersona {
  readonly name: string;
  readonly industries: readonly string[];
  readonly employeesMin: number | null;
  readonly employeesMax: number | null;
  readonly locations: readonly string[];
  readonly signals: readonly string[];
  readonly keywords: readonly string[];
  readonly negatives: readonly string[];
  readonly pains: readonly string[];
  readonly disqualifiers: readonly string[];
  /** Site signal rules (CR-141): read by the hard rules and the boost, not shown to the model. */
  readonly siteSignals?: {
    readonly required: readonly string[];
    readonly excluded: readonly string[];
    readonly boosted: readonly string[];
  };
}

/** What the prompt says of the company: what the workspace imported, and what research wrote. */
export interface ScoreCompany {
  readonly name: string;
  readonly domain: string;
  readonly employees: number | null;
  readonly industry: string | null;
  readonly location: string | null;
  /** Research's brief and fields, as plain lines. */
  readonly research: readonly string[];
}

const listed = (label: string, values: readonly string[]) =>
  values.length === 0 ? null : `${label}: ${values.join("; ")}`;

function sizeOf(persona: ScorePersona): string | null {
  const { employeesMin: min, employeesMax: max } = persona;
  if (min === null && max === null) return null;
  if (max === null) return `Size: at least ${String(min)} people`;
  if (min === null) return `Size: at most ${String(max)} people`;
  return `Size: ${String(min)} to ${String(max)} people`;
}

export function scoreUserMessage(persona: ScorePersona, company: ScoreCompany): string {
  const imported = [
    `Name: ${company.name}`,
    `Website: ${company.domain}`,
    company.employees === null ? null : `Staff: ${String(company.employees)}`,
    company.industry === null ? null : `Industry: ${company.industry}`,
    company.location === null ? null : `Location: ${company.location}`,
  ].filter((line) => line !== null);
  return [
    `The persona: ${persona.name}.`,
    [
      listed("Industries", persona.industries),
      sizeOf(persona),
      listed("Places", persona.locations),
      listed("Buying signals", persona.signals),
      listed("Words that mark a fitting company", persona.keywords),
      listed("Words that mark a company to skip", persona.negatives),
      listed("Problems our offer solves", persona.pains),
      listed("Rules a company out", persona.disqualifiers),
    ]
      .filter((line) => line !== null)
      .join("\n"),
    "The company:",
    quoteUntrusted("company", [...imported, ...company.research].join("\n")),
  ].join("\n\n");
}
