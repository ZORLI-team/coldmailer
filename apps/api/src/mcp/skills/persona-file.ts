/**
 * `personas/<id>.md` of the research skill (CR-181): one persona's rules for
 * picking companies, as saved now, in the order an agent checks them.
 */
import { FIT_SCORE_MAX } from "@ce/core/constants";
import { siteSignalOf } from "@ce/core/site-signals";
import { goalFor, wholeOffer } from "./offer-lines.ts";
import type { WorkspaceProfile, MarkedCompany, OwnSignals, SkillPersona } from "./profile.ts";
import { field, oneLine, section } from "./text.ts";

type Persona = SkillPersona["persona"];

export const personaPath = (id: string): string => `personas/${id}.md`;

/** A site signal as a person reads it, with how it is found: the catalog's, or one the workspace defined. */
function signalText(code: string, own: OwnSignals): string {
  const signal = siteSignalOf(code);
  if (signal !== null) return `${signal.label} (\`${code}\`: ${signal.description})`;
  const defined = own.get(code);
  if (defined === undefined) return code;
  const looksFor = [
    ...defined.words.map((word) => `the words "${word}"`),
    ...defined.addresses.map((address) => `a link to ${address}`),
  ];
  return `${defined.name} (\`${code}\`: any page with ${looksFor.join(" or ")})`;
}

function sizeOf({ employeesMin: min, employeesMax: max }: Persona["companies"]): string[] {
  if (min !== null && max !== null) return [`${String(min)} to ${String(max)} employees`];
  if (min !== null) return [`at least ${String(min)} employees`];
  return max === null ? [] : [`at most ${String(max)} employees`];
}

const why = (text: string | null): string[] => field("Why", text === null ? [] : [text]);

function examples(marked: readonly MarkedCompany[], mark: MarkedCompany["mark"]): string[] {
  return marked
    .filter((company) => company.mark === mark)
    .map(({ name, domain }) => (domain === null ? name : `${name} (${domain})`));
}

export function personaFile(
  { persona, offer, marked }: SkillPersona,
  { goals, ownSignals: own }: Pick<WorkspaceProfile, "goals" | "ownSignals">,
): string {
  const { companies, siteSignals, research } = persona;
  const signals = (codes: readonly string[]) => codes.map((code) => signalText(code, own));
  const sells = offer === null || goalFor(offer, goals).sells;
  return [
    `# Persona: ${oneLine(persona.name)}`,
    "",
    `Persona \`${persona.id}\`, version ${String(persona.version)}.`,
    ...section(
      "The offer it is for",
      offer === null
        ? [
            "None is saved for it. Do not guess what is offered: ask the user which offer it is for, and set it with `update_persona`.",
          ]
        : wholeOffer(offer, goals),
    ),
    ...section("Rules a company out", [
      ...field("Skip when", persona.disqualifiers.values),
      ...field("Words that mark a poor fit", persona.negatives.values),
      ...field("Its site must not show", signals(siteSignals.excluded)),
      ...why(persona.disqualifiers.why),
    ]),
    ...section("Which companies fit", [
      ...field("Industries", companies.industries),
      ...field("Size", sizeOf(companies)),
      ...field("Places", companies.locations),
      ...field("Must have", persona.mustHaves.values),
      ...field("Its site must show", signals(siteSignals.required)),
      ...why(companies.why),
    ]),
    ...section("What makes one stronger", [
      ...field(sells ? "Buying signals" : "Signs that it fits", persona.signals.values),
      ...field("Words on its own pages", persona.keywords.values),
      ...field("Better when its site shows", signals(siteSignals.boosted)),
      ...why(persona.signals.why),
      ...why(siteSignals.why),
    ]),
    ...section("Who to write to there", [
      ...field("Job titles", persona.titles.values),
      ...field("Seniority", persona.seniority.values),
      ...(persona.untitled
        ? ["- Someone whose job title no page gives fits too, such as the author of an article."]
        : []),
      ...why(persona.titles.why),
      ...why(persona.seniority.why),
      ...field(
        sells ? "Problems the offer solves for them" : "Why it matters to them",
        persona.pains.values,
      ),
    ]),
    ...section("Where to look", field("Pages", research.pages)),
    ...section("What people here decided before", [
      ...field("Marked a fit", examples(marked, "fit")),
      ...field("Marked not a fit", examples(marked, "not_fit")),
    ]),
    "",
    `When the app scores a company itself, ${String(research.fitThreshold)} of ${String(FIT_SCORE_MAX)} qualifies it.`,
    "",
  ].join("\n");
}
