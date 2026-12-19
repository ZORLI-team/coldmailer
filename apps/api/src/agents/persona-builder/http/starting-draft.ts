/**
 * The draft the persona agent works on when a message names none (an agent
 * calling over MCP holds no editor): the draft the agent last wrote, else
 * the persona's current version, else an empty persona for a new one.
 */
import { FIT_THRESHOLD_DEFAULT, RESEARCH_MAX_PAGES } from "@ce/core/constants";
import type { PersonaDefinition } from "../../../features/personas/index.ts";
import { builderDraftSchema, type BuilderDraft, type BuilderState } from "../model.ts";

const EMPTY_LIST = { values: [], why: null };

export const EMPTY_DRAFT: BuilderDraft = builderDraftSchema.parse({
  name: "",
  offerId: null,
  titles: EMPTY_LIST,
  seniority: EMPTY_LIST,
  companies: { industries: [], employeesMin: null, employeesMax: null, locations: [], why: null },
  signals: EMPTY_LIST,
  keywords: EMPTY_LIST,
  negatives: EMPTY_LIST,
  pains: EMPTY_LIST,
  disqualifiers: EMPTY_LIST,
  research: {
    pages: [],
    maxPages: RESEARCH_MAX_PAGES,
    fitThreshold: FIT_THRESHOLD_DEFAULT,
    why: null,
  },
});

/** A saved version as a draft, in the shape the personas API takes. */
function draftOfVersion({ content }: PersonaDefinition): BuilderDraft {
  return builderDraftSchema.parse({
    name: content.name,
    offerId: content.offerId,
    titles: content.titles,
    seniority: content.seniority,
    companies: content.companies,
    signals: content.signals,
    keywords: content.keywords,
    negatives: content.negatives,
    pains: content.pains,
    disqualifiers: content.disqualifiers,
    research: content.research,
  });
}

export function startingDraft(
  conversation: BuilderState,
  saved: PersonaDefinition | null,
): BuilderDraft {
  if (conversation.draft !== null) return structuredClone(conversation.draft);
  return saved === null ? structuredClone(EMPTY_DRAFT) : draftOfVersion(saved);
}
