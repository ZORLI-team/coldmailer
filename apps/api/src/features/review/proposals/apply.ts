/**
 * A proposal applied to a persona's content (AC-F041-2): the same content
 * with that one change, ready to save as the next version; null when the
 * persona already says it, so there is nothing to save.
 */
import type { PersonaContent } from "../../personas/index.ts";
import type { PersonaVersionRow } from "../../personas/store.ts";
import type { PersonaFacts, ProposalChange } from "./propose.ts";

const same = (left: string, right: string) =>
  left.trim().toLowerCase() === right.trim().toLowerCase();

/** A version row as the content `savePersonaVersion` takes. */
export function contentOf(row: PersonaVersionRow): PersonaContent {
  return {
    name: row.name,
    offerId: row.offerId,
    titles: row.titles,
    seniority: row.seniority,
    companies: row.companies,
    signals: row.signals,
    keywords: row.keywords,
    negatives: row.negatives,
    pains: row.pains,
    disqualifiers: row.disqualifiers,
    research: row.research,
    ...(row.siteSignals === null ? {} : { siteSignals: row.siteSignals }),
  };
}

/** What proposals read of a version. */
export function factsOf(content: PersonaContent): PersonaFacts {
  return {
    titles: content.titles.values,
    negatives: content.negatives.values,
    disqualifiers: content.disqualifiers.values,
    locations: content.companies.locations,
    employeesMin: content.companies.employeesMin,
    employeesMax: content.companies.employeesMax,
    threshold: content.research.fitThreshold,
  };
}

function without(values: readonly string[], value: string): string[] {
  return values.filter((each) => !same(each, value));
}

export function applyChange(
  content: PersonaContent,
  change: ProposalChange,
): PersonaContent | null {
  const { value } = change;
  const text = String(value);
  const number = Number(value);
  switch (change.kind) {
    case "raise_threshold":
    case "lower_threshold":
      return content.research.fitThreshold === number
        ? null
        : { ...content, research: { ...content.research, fitThreshold: number } };
    case "widen_size_min":
      return content.companies.employeesMin === number
        ? null
        : { ...content, companies: { ...content.companies, employeesMin: number } };
    case "widen_size_max":
      return content.companies.employeesMax === number
        ? null
        : { ...content, companies: { ...content.companies, employeesMax: number } };
    case "add_location":
      return content.companies.locations.some((each) => same(each, text))
        ? null
        : {
            ...content,
            companies: { ...content.companies, locations: [...content.companies.locations, text] },
          };
    case "add_negative":
      return content.negatives.values.some((each) => same(each, text))
        ? null
        : {
            ...content,
            negatives: { ...content.negatives, values: [...content.negatives.values, text] },
          };
    case "remove_title": {
      const titles = without(content.titles.values, text);
      return titles.length === content.titles.values.length
        ? null
        : { ...content, titles: { ...content.titles, values: titles } };
    }
    case "remove_disqualifier": {
      const disqualifiers = without(content.disqualifiers.values, text);
      const negatives = without(content.negatives.values, text);
      return disqualifiers.length === content.disqualifiers.values.length &&
        negatives.length === content.negatives.values.length
        ? null
        : {
            ...content,
            disqualifiers: { ...content.disqualifiers, values: disqualifiers },
            negatives: { ...content.negatives, values: negatives },
          };
    }
  }
}
