/**
 * What an agent researches a company from (CR-185): what the persona looks
 * for, and the text of the pages the product saved, marked as someone
 * else's words. All pages come at once, so one call is enough.
 */
import { RESEARCH_PAGE_TEXT_MAX_CHARACTERS } from "@ce/core/constants";
import { quoteUntrusted, UNTRUSTED_TEXT_RULE } from "@ce/core/untrusted";
import { storedPages } from "../../../workflows/research/fetch/cache.ts";
import { sourcePages } from "../../../workflows/research/extract/pages.ts";
import type { TaskRow } from "../context.ts";
import type { WorkContext } from "../replies/material.ts";
import { briefOfTask, personaOf, type Persona } from "./asks.ts";

/** How a good researcher works, for every company (CR-188). */
const METHOD = [
  "How to research, for a first email that one person writes to another:",
  "1. Find out what they do all day and for whom, what changed lately and when, and how the work gets done.",
  "2. Look where people write plainly: job posts, case studies, the team page, news, then the rest of the site. You may open other public pages, never one behind a sign-in.",
  "3. Put every useful fact in findings, each with its page, exact words and date. Their own words about a problem are worth most.",
  "4. Look for what speaks against writing now as hard as for what speaks for it, and put it in findings too.",
  "5. A conclusion of your own is guessed. When two pages disagree, list both.",
  "6. Leave out private life: family, health, religion, politics, a home, personal posts.",
  "7. Stop once you have one strong reason to write, a second fact that supports it and the right person, or when new pages add nothing.",
].join("\n");

const listed = (label: string, values: readonly string[]) =>
  values.length === 0 ? null : `${label}: ${values.join("; ")}.`;

function sizeOf({ companies: { employeesMin: min, employeesMax: max } }: Persona): string | null {
  if (min === null && max === null) return null;
  if (max === null) return `Team size wanted: at least ${String(min)}.`;
  return min === null
    ? `Team size wanted: at most ${String(max)}.`
    : `Team size wanted: ${String(min)} to ${String(max)}.`;
}

const lookFor = (persona: Persona): string =>
  [
    `The companies we look for: ${persona.name}.`,
    listed("Industries", persona.companies.industries),
    sizeOf(persona),
    listed("Places wanted", persona.companies.locations),
    listed("Job titles to look for", persona.titles.values),
    listed("Levels to look for", persona.seniority.values),
    listed("Words that mark a fitting company", persona.keywords.values),
    listed("Problems our offer solves", persona.pains.values),
  ]
    .filter((line) => line !== null)
    .join("\n");

export async function toResearch(context: WorkContext, task: TaskRow): Promise<string | null> {
  const brief = await briefOfTask(context, task);
  const persona = brief === null ? null : await personaOf(context.repository, brief);
  if (brief === null || persona === null) return null;
  const read = brief.handedOver?.pages ?? brief.pages;
  const { sources } = await sourcePages(storedPages(context.blobs), read);
  return [
    UNTRUSTED_TEXT_RULE,
    METHOD,
    lookFor(persona),
    ...sources.map(({ number, url, title, text }) =>
      [
        `Page ${String(number)}: ${url}${title === null ? "" : ` (${title})`}`,
        quoteUntrusted(`page ${String(number)}`, text.slice(0, RESEARCH_PAGE_TEXT_MAX_CHARACTERS)),
      ].join("\n"),
    ),
  ].join("\n\n");
}
