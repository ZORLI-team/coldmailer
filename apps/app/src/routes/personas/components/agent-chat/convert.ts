/**
 * The agent's draft as the editor's fields: the same shape the editor
 * builds from a saved version, numbers as text and a line to type in for
 * each empty list.
 */
import type { PersonaDraft } from "../draft.ts";
import type { AgentDraft } from "./queries.ts";

const lines = (values: readonly string[]) => (values.length === 0 ? [""] : [...values]);
const numberText = (value: number | null) => (value === null ? "" : String(value));
const part = (value: { values: readonly string[]; why: string | null }) => ({
  values: lines(value.values),
  why: value.why ?? "",
});

export function draftOfAgent(draft: AgentDraft): PersonaDraft {
  const { companies, research } = draft;
  return {
    name: draft.name,
    offerId: draft.offerId ?? "",
    titles: part(draft.titles),
    signals: part(draft.signals),
    pains: part(draft.pains),
    keywords: part(draft.keywords),
    negatives: part(draft.negatives),
    disqualifiers: part(draft.disqualifiers),
    seniority: { values: [...draft.seniority.values], why: draft.seniority.why ?? "" },
    companies: {
      industries: lines(companies.industries),
      employeesMin: numberText(companies.employeesMin),
      employeesMax: numberText(companies.employeesMax),
      locations: lines(companies.locations),
      why: companies.why ?? "",
    },
    research: {
      pages: lines(research.pages),
      maxPages: String(research.maxPages),
      fitThreshold: String(research.fitThreshold),
      why: research.why ?? "",
    },
  };
}
