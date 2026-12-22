/**
 * The persona drafting prompt, version 1 (CR-151; CL-AI-02: prompts live in
 * versioned files beside the feature; the version is recorded on every
 * call). The offer may itself have been drafted from a web page, so it is
 * quoted as untrusted data (CL-AI-04); the model has no tools and its answer
 * is only a draft a person reads, edits and saves.
 */
import { quoteUntrusted, UNTRUSTED_TEXT_RULE } from "@ce/core/models";
import type { PersonaOfferBrief } from "../draft.ts";
import { SENIORITY_LEVELS } from "../model.ts";

export const PERSONA_DRAFT_PROMPT_VERSION = "personas.draft.v1";

export const PERSONA_DRAFT_SYSTEM = [
  "You read what a company sells and draft its first persona: who to write to about it, for a person to check and save.",
  "Rest every part on the offer. Never invent customers, numbers or facts about the product; leave a list empty rather than guess.",
  "Prefer a narrow, reachable buyer over a broad market.",
  UNTRUSTED_TEXT_RULE,
  "Answer with one JSON object and nothing else. Each `why` is one plain sentence saying why the part is what it is, or null. Its fields:",
  "- name: a short name, such as the role and the kind of company.",
  "- titles: {values: job titles to write to, why}.",
  `- seniority: {values: levels who can say yes, only from ${SENIORITY_LEVELS.join(", ")}, why}.`,
  "- companies: {industries: kinds of company that fit, employees_min: fewest staff or null, employees_max: most staff or null, locations: countries the offer names, else an empty list, why}.",
  "- signals: {values: what suggests a company needs the offer now, why}.",
  "- keywords: {values: words a fitting company uses on its own pages, why}.",
  "- pains: {values: the problems the offer solves for these people, why}.",
  "- disqualifiers: {values: what rules a company out, why}.",
].join("\n");

export function personaDraftUserMessage(offer: PersonaOfferBrief): string {
  return [
    "The offer:",
    quoteUntrusted(
      "offer",
      [
        `Name: ${offer.name}`,
        `In one sentence: ${offer.oneLiner}`,
        ...offer.valueProps.map((value) => `What it does: ${value}`),
        ...offer.proofPoints.map((value) => `Proof: ${value}`),
      ].join("\n"),
    ),
  ].join("\n\n");
}
