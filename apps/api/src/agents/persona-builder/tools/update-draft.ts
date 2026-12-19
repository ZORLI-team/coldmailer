/**
 * The persona agent's `update_draft` tool (AC-F034-3): the parts the model
 * changed, each in full, validated against the personas API's own limits
 * (CL-AI-03: an answer outside them is asked again once, then the turn
 * fails), then laid over the draft. The offer is never the agent's to
 * change. The result is only a draft: a person saves it as a version.
 */
import {
  FIT_SCORE_MAX,
  PERSONA_AGENT_MESSAGE_MAX_CHARACTERS,
  PERSONA_LIST_ITEMS_MAX,
  PERSONA_TEXT_MAX_CHARACTERS,
  PERSONA_WHY_MAX_CHARACTERS,
  RESEARCH_MAX_PAGES,
} from "@ce/core/constants";
import { z } from "zod";
import { SENIORITY_LEVELS } from "../../../features/personas/index.ts";
import { builderDraftSchema, type BuilderDraft, type DraftPart } from "../model.ts";
import { NAME_MAX_CHARACTERS } from "@ce/core/constants";

const value = z.string().trim().min(1).max(PERSONA_TEXT_MAX_CHARACTERS);
const values = z.array(value).max(PERSONA_LIST_ITEMS_MAX);
const why = z.string().trim().max(PERSONA_WHY_MAX_CHARACTERS).nullable();
const list = z.object({ values, why }).nullable();
const staff = z.number().int().nonnegative().nullable();

const companies = z
  .object({
    industries: values,
    employees_min: staff,
    employees_max: staff,
    locations: values,
    why,
  })
  .refine(
    (part) =>
      part.employees_min === null ||
      part.employees_max === null ||
      part.employees_min <= part.employees_max,
    { error: "the fewest staff is more than the most" },
  )
  .nullable();

export const draftChangesSchema = z.object({
  name: z.string().trim().min(1).max(NAME_MAX_CHARACTERS).nullable(),
  titles: list,
  seniority: z
    .object({ values: z.array(z.enum(SENIORITY_LEVELS)).max(SENIORITY_LEVELS.length), why })
    .nullable(),
  companies,
  signals: list,
  keywords: list,
  negatives: list,
  pains: list,
  disqualifiers: list,
  research: z
    .object({
      pages: values,
      max_pages: z.number().int().min(1).max(RESEARCH_MAX_PAGES),
      fit_threshold: z.number().int().min(0).max(FIT_SCORE_MAX),
      why,
    })
    .nullable(),
});
export type DraftChanges = z.output<typeof draftChangesSchema>;

const reply = z.string().trim().min(1).max(PERSONA_AGENT_MESSAGE_MAX_CHARACTERS);

/** The first call's answer: a reply, the pages to read first, and the changes. */
export const firstAnswerSchema = z.object({
  reply,
  read: z.array(z.string()),
  changes: draftChangesSchema,
});

/** The answer once pages were read: no `read` (no more tools but the draft). */
export const afterPagesAnswerSchema = z.object({ reply, changes: draftChangesSchema });

const note = (text: string | null) => (text === null || text === "" ? null : text);
const unique = <Value>(items: readonly Value[]) => [...new Set(items)];

/** The parts `changes` names, laid over `draft`; answers the new draft and what changed. */
export function applyChanges(
  draft: BuilderDraft,
  changes: DraftChanges,
): { draft: BuilderDraft; changed: DraftPart[] } {
  const next: Record<string, unknown> = { ...draft };
  const changed: DraftPart[] = [];
  const set = (part: DraftPart, content: unknown) => {
    if (JSON.stringify(content) === JSON.stringify(draft[part])) return;
    next[part] = content;
    changed.push(part);
  };
  if (changes.name !== null) set("name", changes.name);
  for (const part of [
    "titles",
    "signals",
    "keywords",
    "negatives",
    "pains",
    "disqualifiers",
  ] as const) {
    const change = changes[part];
    if (change !== null) set(part, { values: unique(change.values), why: note(change.why) });
  }
  if (changes.seniority !== null)
    set("seniority", {
      values: SENIORITY_LEVELS.filter((level) => changes.seniority?.values.includes(level)),
      why: note(changes.seniority.why),
    });
  if (changes.companies !== null) {
    const { industries, employees_min, employees_max, locations } = changes.companies;
    set("companies", {
      industries: unique(industries),
      employeesMin: employees_min,
      employeesMax: employees_max,
      locations: unique(locations),
      why: note(changes.companies.why),
    });
  }
  if (changes.research !== null) {
    const { pages, max_pages, fit_threshold } = changes.research;
    set("research", {
      pages: unique(pages),
      maxPages: max_pages,
      fitThreshold: fit_threshold,
      why: note(changes.research.why),
    });
  }
  return { draft: builderDraftSchema.parse(next), changed };
}
