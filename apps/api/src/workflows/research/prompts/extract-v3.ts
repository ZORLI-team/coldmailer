/**
 * The research extraction prompt, version 3 (CL-AI-02: prompts live in
 * versioned files beside the feature; the version is recorded on every
 * call). The company's pages are quoted as untrusted data (CL-AI-04): the
 * model has no tools, and nothing a page says can make research read more
 * or do anything; its answer is checked by code before it is kept. Version
 * 2 (CR-178) also asks, for each rule that rules a company out, whether the
 * pages show it, with the words that do. Version 3 (CR-185) asks the same
 * about each thing a company must have.
 */
import { quoteUntrusted, UNTRUSTED_TEXT_RULE } from "@ce/core/models";

export const RESEARCH_EXTRACT_PROMPT_VERSION = "research.extract.v3";

export const RESEARCH_EXTRACT_SYSTEM = [
  "You read a company's own web pages and write a short research brief for a salesperson, with quotes they can check.",
  "State only what the pages say. Never guess numbers, customers, tools or plans; use null or an empty list when the pages do not say.",
  UNTRUSTED_TEXT_RULE,
  "Answer with one JSON object and nothing else, with these fields:",
  "- summary: two or three sentences on what the company does and for whom.",
  "- what_they_do: what it sells or does, or null.",
  "- who_they_serve: its customers or clients, or null.",
  "- team_size: what the pages say about its size, or null.",
  "- locations, hiring, tools: lists of short items (where it works, roles it is hiring for, software it uses).",
  "- signals: the buying signals listed below that the pages show, in the words of the list.",
  "- evidence: quotes that back your fields, best first: page (the page's number), quote (words copied exactly from that page, at most one sentence) and supports (the field it backs).",
  "- ruled_out: one entry for each numbered rule listed below that rules a company out, or an empty list when none is listed: rule (its number), shown (true only when a page says it plainly), page (that page's number, or null) and quote (words copied exactly from that page that show it, at most one sentence, or null). When the pages do not say, answer false; a missing fact does not show a rule.",
  "- must_have: one entry for each numbered thing listed below that a company must have, or an empty list when none is listed: rule (its number), answer (yes or no only when a page says so plainly, else not_said), page (that page's number, or null) and quote (words copied exactly from that page that say it, at most one sentence, or null).",
].join("\n");

export interface ExtractPage {
  readonly number: number;
  readonly url: string;
  readonly title: string | null;
  readonly text: string;
}

/** What the persona looks for, in the workspace's own words. */
export interface ExtractFocus {
  readonly companyName: string;
  readonly signals: readonly string[];
  readonly keywords: readonly string[];
  readonly pains: readonly string[];
  /** What rules a company out (CR-178); missing in a run started before it. */
  readonly disqualifiers?: readonly string[];
  /** What a company must have (CR-185); missing in a run started before it. */
  readonly mustHaves?: readonly string[];
}

const listed = (label: string, values: readonly string[]) =>
  values.length === 0 ? null : `${label}: ${values.join("; ")}`;

const numbered = (label: string, values: readonly string[]) =>
  values.length === 0
    ? null
    : [`${label}:`, ...values.map((value, at) => `${String(at + 1)}. ${value}`)].join("\n");

export function extractUserMessage(focus: ExtractFocus, pages: readonly ExtractPage[]): string {
  return [
    `The company: ${focus.companyName}.`,
    listed("Buying signals to look for", focus.signals),
    listed("Words that mark a fitting company", focus.keywords),
    listed("Problems our offer solves", focus.pains),
    numbered("Rules that rule a company out", focus.disqualifiers ?? []),
    numbered("What a company must have", focus.mustHaves ?? []),
    ...pages.map((page) =>
      [
        `Page ${String(page.number)}: ${page.url}${page.title === null ? "" : ` (${page.title})`}`,
        quoteUntrusted(`page ${String(page.number)}`, page.text),
      ].join("\n"),
    ),
  ]
    .filter((part) => part !== null)
    .join("\n\n");
}
