/**
 * An angle context for the checker's tests and evaluation: the demo
 * agency's evidence (E1, E2, E3) and the demo offer's facts (F1, F2, F3),
 * the built-in first email for Daniel at Northwind Studio, the default
 * first-email lint, no attributes (an evaluation case may add Daniel's
 * meeting length, CR-128), and an answer that passes every check. Made-up
 * values only.
 */
import { DEFAULT_LINT_LIMITS } from "@ce/core/templates";
import type { AttributesLayer } from "../../drafting/index.ts";
import type { AngleContext } from "../context.ts";
import { labelled } from "../context.ts";
import type { AngleAnswer } from "../schema.ts";
import { DEFAULT_FIRST_EMAIL } from "../template.ts";

const COMPANY = "co_01JQ0000000000000000000000";
const OFFER = "ofr_01JQ0000000000000000000000";

export const EVIDENCE_TEXTS = [
  "Now hiring: Billing Coordinator.",
  "We run monthly retainers for 120+ brands, from design to paid social.",
  "Every client gets one invoice a month, sent through Xero.",
] as const;

export const FACT_TEXTS = [
  "InvoiceBot sends payment reminders and stops them when an invoice is paid.",
  "Sends reminders from Xero, QuickBooks Online and FreshBooks.",
  "Agencies on InvoiceBot get paid 9 days sooner on average.",
] as const;

export function angleContext(overrides: Partial<AngleContext> = {}): AngleContext {
  return {
    persona: {
      name: "Agency finance lead",
      pains: ["Chasing late invoices by hand"],
      signals: ["Hiring for accounts receivable, billing or collections"],
    },
    offer: {
      name: "InvoiceBot",
      facts: labelled(
        "F",
        FACT_TEXTS.map((text, at) => ({ id: `${OFFER}/v1/fact/${String(at + 1)}`, text })),
      ),
    },
    company: { name: "Northwind Studio", brief: "Creative studio on monthly retainers." },
    contact: { name: "Daniel Okafor", title: "Operations Director" },
    evidence: labelled(
      "E",
      EVIDENCE_TEXTS.map((text, at) => ({
        id: `${COMPANY}/research/1/evidence/${String(at + 1)}`,
        text,
        url: "https://northwindstudio.example/services",
        title: "Services",
      })),
    ),
    template: DEFAULT_FIRST_EMAIL,
    data: { first_name: "Daniel", name: "Daniel Okafor", company: "Northwind Studio" },
    lint: DEFAULT_LINT_LIMITS,
    attributes: null,
    ...overrides,
  };
}

/** An answer that passes every check against `angleContext()`. */
export function cleanAngle(): AngleAnswer {
  return {
    use_case: "Automate reminders for a large book of monthly retainer invoices.",
    pain: "A billing hire suggests reminders are sent by hand today.",
    slots: [
      { name: "subject", text: "Reminders for 120+ retainers" },
      {
        name: "opener",
        text: "Northwind runs monthly retainers for 120+ brands and is hiring a billing coordinator.",
      },
      {
        name: "bridge",
        text: "If chasing invoices is part of that role, InvoiceBot sends payment reminders from Xero and stops them when an invoice is paid.",
      },
      { name: "ask", text: "Worth a short look next week?" },
    ],
    claims: [
      {
        text: "monthly retainers for 120+ brands",
        about: "prospect",
        sources: [{ label: "E2", quote: "monthly retainers for 120+ brands" }],
      },
      {
        text: "is hiring a billing coordinator",
        about: "prospect",
        sources: [{ label: "E1", quote: "Now hiring: Billing Coordinator." }],
      },
      {
        text: "sends payment reminders from Xero",
        about: "product",
        sources: [{ label: "F2", quote: "Sends reminders from Xero" }],
      },
      {
        text: "stops them when an invoice is paid",
        about: "product",
        sources: [{ label: "F1", quote: "stops them when an invoice is paid" }],
      },
    ],
  };
}

/** Attributes set on the company, Daniel and the sender, as an evaluation case may add them. */
export const ATTRIBUTES: AttributesLayer = {
  company: [
    {
      key: "price_quote_currency",
      title: "Quote currency",
      description: "Quote prices in this currency. Only mention it if they ask about price.",
      value: "EUR",
    },
  ],
  contact: [
    {
      key: "preferred_meeting_length_minutes",
      title: "Meeting length",
      description: "Propose meetings of this many minutes.",
      value: "20",
    },
  ],
  sender: [
    {
      key: "calendar_link",
      title: "Calendar link",
      description: "Offer this link only once they want to meet.",
      value: "https://cal.example/sam",
    },
  ],
};

/** The base context with an evaluation case's changes. */
export function evalContextOf(change: {
  readonly context?:
    | {
        readonly maxWords?: number | undefined;
        readonly maxLinks?: number | undefined;
        readonly offer?: boolean | undefined;
        readonly firstName?: string | null | undefined;
        readonly attributes?: boolean | undefined;
      }
    | undefined;
}): AngleContext {
  const base = angleContext();
  const context = change.context ?? {};
  return {
    ...base,
    lint: {
      maxWords: context.maxWords ?? base.lint.maxWords,
      maxLinks: context.maxLinks ?? base.lint.maxLinks,
    },
    offer: context.offer === false ? null : base.offer,
    data:
      context.firstName === undefined ? base.data : { ...base.data, first_name: context.firstName },
    attributes: context.attributes === true ? ATTRIBUTES : null,
  };
}
