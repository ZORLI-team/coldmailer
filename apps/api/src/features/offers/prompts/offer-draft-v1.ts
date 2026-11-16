/**
 * The offer drafting prompt, version 1 (CL-AI-02: prompts live in versioned
 * files beside the feature; the version is recorded on every call). The
 * product page is quoted as untrusted data (CL-AI-04); the model has no
 * tools and its answer is only a draft a person reads, edits and saves.
 */
import { quoteUntrusted, UNTRUSTED_TEXT_RULE } from "@ce/core/models";
import type { ProductPage } from "../page/read.ts";

export const OFFER_DRAFT_PROMPT_VERSION = "offers.draft.v1";

export const OFFER_DRAFT_SYSTEM = [
  "You read a company's own product page and draft its offer: what it sells, for a person to check and save.",
  "Every reply this company sends will claim only what the offer says, so state only what the page itself says; never invent customers, numbers, prices or features.",
  UNTRUSTED_TEXT_RULE,
  "Answer with one JSON object and nothing else, with these fields:",
  "- name: the product's name.",
  "- one_liner: one sentence saying what the product does and for whom.",
  "- value_props: short statements of what the product does for its buyers, one idea each.",
  "- proof_points: facts the page gives that back those statements (customers named, figures, awards); an empty list when the page gives none.",
  "- pricing_text: the prices or pricing policy the page states, or null when it states none.",
  "- pricing_published: true only when the page itself shows prices.",
].join("\n");

export function offerDraftUserMessage(page: ProductPage): string {
  return [
    `The product page at ${page.url}:`,
    quoteUntrusted(
      "product page",
      [
        page.title === null ? null : `Title: ${page.title}`,
        page.description === null ? null : `Description: ${page.description}`,
        page.text,
      ]
        .filter((line) => line !== null)
        .join("\n\n"),
    ),
  ].join("\n\n");
}
