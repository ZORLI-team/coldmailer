/**
 * What an agent researches a company from (CR-185): what the persona looks
 * for, what we offer them and want from them (CR-254), and the text of the pages the product saved, marked as someone
 * else's words. All pages come at once, so one call is enough.
 */
import { RESEARCH_LINKS_SHOWN_MAX, RESEARCH_PAGE_TEXT_MAX_CHARACTERS } from "@ce/core/constants";
import { PLAIN_AIM } from "@ce/core/offers";
import type { Id } from "@ce/core/ids";
import { quoteUntrusted, UNTRUSTED_TEXT_RULE } from "@ce/core/untrusted";
import { companies, eq } from "@ce/db";
import { offerOfPersona } from "../../angles/index.ts";
import { linksOf, outsideLinksOf } from "../../../workflows/research/fetch/pick.ts";
import { storedPages } from "../../../workflows/research/fetch/cache.ts";
import { sourcePages } from "../../../workflows/research/extract/pages.ts";
import type { TaskRow } from "../context.ts";
import type { WorkContext } from "../replies/material.ts";
import { briefOfTask, personaOf, type Brief, type Persona } from "./asks.ts";
import { offered } from "./offer.ts";

const WORTH_MOST = "Their own words about a problem are worth most.";

/** How a good researcher works, for every company (CR-189). */
const METHOD = [
  "How to research, for a first email that one person writes to another:",
  "1. Find out what they do all day and for whom, what changed lately and when, and how the work gets done.",
  "2. Look where people write plainly: job posts, case studies, the team page, news, then the rest of the site. You may open other public pages, never one behind a sign-in.",
  `3. Put every useful fact in findings, each with its page, exact words and date. ${WORTH_MOST}`,
  "4. Look for what speaks against writing now as hard as for what speaks for it, and put it in findings too.",
  "5. A conclusion of your own is guessed. When two pages disagree, list both.",
  "6. Leave out private life: family, health, religion, politics, a home, personal posts.",
  "7. Stop once you have one strong reason to write, a second fact that supports it and the right person, or when new pages add nothing.",
  "8. When no page names the right person or shows their address, and the user gave you a tool that finds people, such as Hunter, look there and fill in people_from_tools. Without one, leave it out: never work an address out yourself.",
].join("\n");

/** The same when we want something other than a sale (CR-262). */
const methodFor = (sells: boolean) =>
  sells
    ? METHOD
    : METHOD.replace(
        WORTH_MOST,
        "Their own words about what they make, want and welcome are worth most.",
      );

const listed = (label: string, values: readonly string[]) =>
  values.length === 0 ? null : `${label}: ${values.join("; ")}.`;

function sizeOf({ companies: { employeesMin: min, employeesMax: max } }: Persona): string | null {
  if (min === null && max === null) return null;
  if (max === null) return `Team size wanted: at least ${String(min)}.`;
  return min === null
    ? `Team size wanted: at most ${String(max)}.`
    : `Team size wanted: ${String(min)} to ${String(max)}.`;
}

/** The notes a person left on why the persona is what it is. */
const whysOf = (persona: Persona): string[] =>
  [
    persona.companies.why,
    persona.titles.why,
    persona.seniority.why,
    persona.signals.why,
    persona.pains.why,
    persona.disqualifiers.why,
  ].filter((why) => why !== null);

/** The rules that turn a company away, the must-haves and the signals are not here: the form asks each by name. */
const lookFor = (persona: Persona, sells: boolean): string =>
  [
    `The companies we look for: ${persona.name}.`,
    listed("Industries", persona.companies.industries),
    sizeOf(persona),
    listed("Places wanted", persona.companies.locations),
    listed("Job titles to look for", persona.titles.values),
    listed("Levels to look for", persona.seniority.values),
    persona.untitled === true
      ? "Someone whose job title no page gives fits too: name them, and leave the title empty."
      : null,
    listed("Words that mark a fitting company", persona.keywords.values),
    listed(sells ? "Problems our offer solves" : "Why it matters to them", persona.pains.values),
    listed("Words that mark a poor fit", persona.negatives.values),
    listed("Pages to look for", persona.research.pages),
    listed("Why these companies and people", whysOf(persona)),
  ]
    .filter((line) => line !== null)
    .join("\n");

type Copies = ReturnType<typeof storedPages>;

/** The pages the saved ones link to and nobody has read: on the site first, then elsewhere, such as a job board. */
async function unreadLinks(copies: Copies, read: Brief["pages"], domain: string) {
  const known = new Set(read.flatMap(({ address, url }) => [address, url]));
  const onSite = new Set<string>();
  const outside = new Set<string>();
  for (const page of read) {
    const copy = page.outcome === "read" ? await copies.stored(page.address) : null;
    if (copy === null) continue;
    for (const { url } of linksOf(copy.html, copy.url, domain))
      if (!known.has(url)) onSite.add(url);
    for (const url of outsideLinksOf(copy.html, copy.url, domain)) outside.add(url);
  }
  // Room for both: a job board linked last is worth more than the fortieth page of a shop.
  const half = RESEARCH_LINKS_SHOWN_MAX / 2;
  const elsewhere = [...outside].slice(0, half);
  return [...[...onSite].slice(0, RESEARCH_LINKS_SHOWN_MAX - elsewhere.length), ...elsewhere];
}

export async function toResearch(context: WorkContext, task: TaskRow): Promise<string | null> {
  const brief = await briefOfTask(context, task);
  const persona = brief === null ? null : await personaOf(context.repository, brief);
  if (brief === null || persona === null) return null;
  const read = brief.handedOver?.pages ?? brief.pages;
  const offer = await offerOfPersona(
    context,
    { workspaceId: context.workspaceId, personaId: brief.personaId as Id<"prs"> },
    persona.offerId,
  );
  const { sells } = offer?.context.aim ?? PLAIN_AIM;
  const copies = storedPages(context.blobs);
  const { sources } = await sourcePages(copies, read);
  const [company] = await context.repository.select(companies, {
    where: eq(companies.id, brief.companyId),
    limit: 1,
  });
  const links = company === undefined ? [] : await unreadLinks(copies, read, company.domain);
  return [
    UNTRUSTED_TEXT_RULE,
    methodFor(sells),
    await offered(context.repository, offer),
    lookFor(persona, sells),
    ...sources.map(({ number, url, title, text }) =>
      [
        `Page ${String(number)}: ${url}${title === null ? "" : ` (${title})`}${text.length > RESEARCH_PAGE_TEXT_MAX_CHARACTERS ? ", cut here: open it for the rest" : ""}`,
        quoteUntrusted(`page ${String(number)}`, text.slice(0, RESEARCH_PAGE_TEXT_MAX_CHARACTERS)),
      ].join("\n"),
    ),
    ...(links.length === 0
      ? []
      : [
          `Links on these pages that nobody has read. Open the ones that may say what changed, how they work or who does what:\n${quoteUntrusted("links", links.join("\n"))}`,
        ]),
  ].join("\n\n");
}
