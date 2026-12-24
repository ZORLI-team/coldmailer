/**
 * The fields research extracts from a company's pages (AC-F037-2), as the
 * model answers them; the runner validates the answer with this schema and
 * asks once more when it does not match (CL-AI-03).
 *
 * | Field | What |
 * | --- | --- |
 * | `summary` | The company brief: two or three sentences on what it does and for whom. |
 * | `what_they_do` | What the company sells or does, or null. |
 * | `who_they_serve` | Its customers or clients, or null. |
 * | `team_size` | What its pages say about its size ("about 60 people"), or null. |
 * | `locations` | Where it is or works. |
 * | `hiring` | Roles it is hiring for. |
 * | `tools` | Tools and software it says it uses. |
 * | `signals` | The persona's buying signals its pages show. |
 * | `evidence` | Quotes that back the fields: the page's number, the exact words, the field. |
 * | `ruled_out` | For each rule that rules a company out: whether its pages show it, and the quote (CR-178). |
 * | `must_have` | For each thing a company must have: whether its pages say so, and the quote (CR-185). |
 *
 * Every quote is checked against the stored page before it is kept
 * (`evidence.ts`); the rest of the answer is stored as the brief's facts.
 */
import {
  RESEARCH_BRIEF_MAX_CHARACTERS,
  RESEARCH_FACT_ITEMS_MAX,
  RESEARCH_PAGE_TEXT_MAX_CHARACTERS,
} from "@ce/core/constants";
import type { ResearchFacts } from "@ce/db";
import { z } from "zod";

/** The fields a quote may back. */
export const EVIDENCE_FIELDS = Object.freeze([
  "summary",
  "what_they_do",
  "who_they_serve",
  "team_size",
  "locations",
  "hiring",
  "tools",
  "signals",
] as const);

const text = z.string().trim().max(RESEARCH_BRIEF_MAX_CHARACTERS);
const optional = text.nullable();
const items = z.array(text).max(RESEARCH_FACT_ITEMS_MAX);

export const extractionSchema = z.object({
  summary: text.min(1),
  what_they_do: optional,
  who_they_serve: optional,
  team_size: optional,
  locations: items,
  hiring: items,
  tools: items,
  signals: items,
  evidence: z.array(
    z.object({
      page: z.number().int().positive(),
      quote: z.string().max(RESEARCH_PAGE_TEXT_MAX_CHARACTERS),
      supports: z.enum(EVIDENCE_FIELDS),
    }),
  ),
  ruled_out: z
    .array(
      z.object({
        rule: z.number().int().positive(),
        shown: z.boolean(),
        page: z.number().int().positive().nullable(),
        quote: z.string().max(RESEARCH_PAGE_TEXT_MAX_CHARACTERS).nullable(),
      }),
    )
    .default([]),
  must_have: z
    .array(
      z.object({
        rule: z.number().int().positive(),
        answer: z.enum(["yes", "no", "not_said"]),
        page: z.number().int().positive().nullable(),
        quote: z.string().max(RESEARCH_PAGE_TEXT_MAX_CHARACTERS).nullable(),
      }),
    )
    .default([]),
});
export type ExtractionAnswer = z.output<typeof extractionSchema>;

const blank = (value: string | null) => (value === null || value === "" ? null : value);
const kept = (values: readonly string[]) => values.filter((value) => value !== "");

/** The answer's fields, as the brief stores them. */
export function factsOf(answer: ExtractionAnswer): ResearchFacts {
  return {
    whatTheyDo: blank(answer.what_they_do),
    whoTheyServe: blank(answer.who_they_serve),
    teamSize: blank(answer.team_size),
    locations: kept(answer.locations),
    hiring: kept(answer.hiring),
    tools: kept(answer.tools),
    signals: kept(answer.signals),
  };
}
