/**
 * The research extraction prompt, version 1 (CL-AI-02: prompts live in
 * versioned files beside the feature; the version is recorded on every
 * call). The company's pages are quoted as untrusted data (CL-AI-04): the
 * model has no tools, and nothing a page says can make research read more
 * or do anything; its answer is checked by code before it is kept.
 */
import { quoteUntrusted, UNTRUSTED_TEXT_RULE } from "@ce/core/models";

export const RESEARCH_EXTRACT_PROMPT_VERSION = "research.extract.v1";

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
}

const listed = (label: string, values: readonly string[]) =>
  values.length === 0 ? null : `${label}: ${values.join("; ")}`;

export function extractUserMessage(focus: ExtractFocus, pages: readonly ExtractPage[]): string {
  return [
    `The company: ${focus.companyName}.`,
    listed("Buying signals to look for", focus.signals),
    listed("Words that mark a fitting company", focus.keywords),
    listed("Problems our offer solves", focus.pains),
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
