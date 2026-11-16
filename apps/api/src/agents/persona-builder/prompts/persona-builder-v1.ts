/**
 * The persona agent's prompt, version 1 (CL-AI-02: prompts live in
 * versioned files beside the feature; the version is recorded on every
 * call). The agent has two tools: `read_pages` (only in the first call of a
 * turn, before any page is in front of it, and only for sites the person
 * named or the offer's own site) and `update_draft` (its `changes`, a draft
 * the person reviews and saves). Pages reach the model quoted as untrusted
 * data, in a call that offers no tool to read more (CL-AI-04).
 */
import { quoteUntrusted, UNTRUSTED_TEXT_RULE } from "@ce/core/models";
import { PERSONA_AGENT_PAGES_PER_MESSAGE } from "@ce/core/constants";
import type { BuilderDraft, OfferBrief } from "../model.ts";
import type { ReadOutcome } from "../tools/read-pages.ts";

export const PERSONA_BUILDER_PROMPT_VERSION = "personas.builder.v1";

const ROLE = [
  "You help a founder describe who they sell to, as a persona: job titles, seniority, which companies (industries, staff range, locations), buying signals, keywords found on a fitting company's pages, negative keywords, pains, disqualifiers (skip when) and research settings (pages to read, page budget, fit threshold).",
  "Every part has a why note: one or two plain sentences saying why the part is what it is, in the founder's terms.",
  "Keep the founder's own choices; change only what their message asks for or what a page you read shows. Never invent customers, numbers or facts about the product.",
  "When the persona has no name yet, give it a short one, such as the role and the kind of company.",
  "Seniority levels are only: founder, c_level, vice_president, head, director, manager, individual.",
  "Write short, plain replies: say what you read and what you changed, and ask one question when something is unclear.",
];

const CHANGES = [
  "- changes: the parts you change, each in full as it should now read; null for a part you leave as it is.",
  "  name: string or null. titles, signals, keywords, negatives, pains, disqualifiers: {values: string[], why: string or null} or null.",
  "  seniority: {values: levels[], why} or null. companies: {industries: string[], employees_min: number or null, employees_max: number or null, locations: string[], why} or null.",
  "  research: {pages: string[], max_pages: number, fit_threshold: number, why} or null.",
];

/** The first call of a turn: the agent may ask to read pages, or answer straight away. */
export const PERSONA_BUILDER_SYSTEM = [
  ...ROLE,
  `You may read up to ${String(PERSONA_AGENT_PAGES_PER_MESSAGE)} pages of the product's site or of a site the founder named, when that helps. Pages on other sites are not read.`,
  "Answer with one JSON object and nothing else, with these fields:",
  "- reply: your message to the founder.",
  "- read: the full https addresses of the pages to read before you answer; an empty list when you need none.",
  ...CHANGES,
].join("\n");

/** The second call, once pages were read: no more pages, only the reply and the changes. */
export const PERSONA_BUILDER_AFTER_PAGES_SYSTEM = [
  ...ROLE,
  UNTRUSTED_TEXT_RULE,
  "The pages you asked for were read and are quoted below; use what they say about the product and its buyers.",
  "Answer with one JSON object and nothing else, with these fields:",
  "- reply: your message to the founder, naming what the pages showed.",
  ...CHANGES,
].join("\n");

function offerText(offer: OfferBrief | null): string {
  if (offer === null) return "The persona is not tied to an offer yet.";
  return [
    `The offer: ${offer.name}. ${offer.oneLiner}`,
    offer.productUrl === null ? null : `Its site: ${offer.productUrl}`,
    offer.valueProps.length === 0 ? null : `What it does: ${offer.valueProps.join("; ")}`,
  ]
    .filter((line) => line !== null)
    .join("\n");
}

/** The founder's message with what the agent works on: the offer and the current draft. */
export function personaBuilderUserMessage(
  text: string,
  draft: BuilderDraft,
  offer: OfferBrief | null,
): string {
  return [
    offerText(offer),
    `The persona draft now: ${JSON.stringify(draft)}`,
    `The founder says: ${text}`,
  ].join("\n\n");
}

/** The pages read for this turn, each quoted as untrusted data. */
export function pagesMessage(outcomes: readonly ReadOutcome[]): string {
  return outcomes
    .map((outcome) =>
      outcome.page === null
        ? `${outcome.url} could not be read.`
        : [
            `The page at ${outcome.page.url}:`,
            quoteUntrusted(
              "page",
              [
                outcome.page.title === null ? null : `Title: ${outcome.page.title}`,
                outcome.page.text,
              ]
                .filter((line) => line !== null)
                .join("\n\n"),
            ),
          ].join("\n"),
    )
    .join("\n\n");
}
