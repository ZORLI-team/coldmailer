/**
 * The angle writer's prompt, version 1 (CL-AI-02: prompts live in versioned
 * files beside the feature; the version is recorded on every call). The
 * persona and the offer are the workspace's own words; the company's brief,
 * its evidence and the contact came from the company's pages, so they are
 * quoted as untrusted data (CL-AI-04): the model has no tools, and code
 * checks every claim it makes against the stored snippets. A second try
 * names the checks the first one failed.
 */
import { quoteUntrusted, UNTRUSTED_TEXT_RULE } from "@ce/core/models";
import { slotsOf } from "@ce/core/templates";
import type { AngleContext } from "../context.ts";

export const ANGLE_PROMPT_VERSION = "angles.first_email.v1";

export const ANGLE_SYSTEM = [
  "You write the angle of a first cold email to one person at one company, for a salesperson to review: the use case our offer serves for them, the pain we guess they have, and the text of the email's AI slots.",
  "Every statement about the company or the person must rest on a numbered piece of evidence (E1, E2...) and quote its exact words; every statement about the product must rest on an offer fact (F1, F2...) and quote its exact words. Say nothing you cannot cite.",
  "Keep the email short and plain: no links, no prices, no flattery, one question as the next step.",
  UNTRUSTED_TEXT_RULE,
  "Answer with one JSON object and nothing else, with these fields:",
  "- use_case: one sentence: what our offer would do for this company.",
  "- pain: one sentence: the problem we guess they have, and the evidence that suggests it.",
  "- slots: one {name, text} per AI slot of the template, in plain text; the data slots are filled by code.",
  "- claims: every statement the slots make about the prospect (about: prospect) or the product (about: product), as {text, about, sources}, where text is the statement's words as they appear in the email and sources are {label, quote}: the label it rests on and the exact words of that evidence or fact.",
].join("\n");

/** What the checker found wrong with the previous try, for the one regeneration. */
export interface AngleRetry {
  readonly email: string;
  readonly problems: readonly string[];
}

const listed = (label: string, values: readonly string[]) =>
  values.length === 0 ? null : `${label}: ${values.join("; ")}`;

function templateLines(context: AngleContext): string[] {
  const { subject, body } = context.template;
  const slots = slotsOf(subject, body);
  const ai = slots.filter((slot) => slot.kind === "ai");
  return [
    "The first email's template ({{ai:name}} slots are yours; {{name}} slots are filled by code; a ? marks an optional slot):",
    `Subject: ${subject}`,
    body,
    `AI slots to write: ${ai.map((slot) => `${slot.name}${slot.required ? "" : " (optional)"}`).join(", ")}`,
    `The whole email may have at most ${String(context.lint.maxWords)} words and ${String(context.lint.maxLinks)} links.`,
  ];
}

export function angleUserMessage(context: AngleContext, retry: AngleRetry | null = null): string {
  const { persona, offer, company, contact } = context;
  const parts = [
    "Write the angle of a first email to the person below.",
    [
      `The persona: ${persona.name}.`,
      listed("Problems our offer solves", persona.pains),
      listed("Buying signals", persona.signals),
    ]
      .filter((line) => line !== null)
      .join("\n"),
    offer === null
      ? "The offer: none is named; make no claim about the product."
      : [
          `The offer: ${offer.name}.`,
          ...offer.facts.map((fact) => `${fact.label}: ${fact.text}`),
        ].join("\n"),
    `The company: ${company.name}.`,
    quoteUntrusted(
      "company",
      [
        company.brief === null ? null : `Brief: ${company.brief}`,
        ...context.evidence.map((item) => `${item.label}: ${item.text}`),
      ]
        .filter((line) => line !== null)
        .join("\n"),
    ),
    "The person:",
    quoteUntrusted(
      "contact",
      [`Name: ${contact.name ?? "unknown"}`, `Title: ${contact.title ?? "unknown"}`].join("\n"),
    ),
    templateLines(context).join("\n"),
    "Write the angle.",
  ];
  if (retry !== null)
    parts.push(
      [
        "Your previous answer failed these checks; write it again and fix them:",
        ...retry.problems.map((problem) => `- ${problem}`),
        quoteUntrusted("previous email", retry.email),
      ].join("\n"),
    );
  return parts.join("\n\n");
}
