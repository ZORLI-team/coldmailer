/**
 * A drafting context built in memory, for the checker's tests and its
 * evaluation set: InvoiceBot replying to Priya at Copperleaf, every layer
 * filled. Fake values only.
 */
import { DRAFT_REPLY_MAX_WORDS } from "@ce/core/constants";
import type { DraftingContext } from "../context/layers.ts";
import type { DraftAnswer } from "../schema.ts";

export const SIGNATURE = "Sam Rivera\nInvoiceBot";

export function contextFixture(overrides: Partial<DraftingContext> = {}): DraftingContext {
  return {
    rules: {
      senderName: "Sam Rivera",
      senderAddress: "sam@invoicebot.example",
      intent: "interested",
      mode: "full",
      maxWords: DRAFT_REPLY_MAX_WORDS,
      language: "en",
    },
    voice: { tone: "Plain and warm.", bannedPhrases: ["circle back"], signature: SIGNATURE },
    offer: {
      name: "InvoiceBot",
      productUrl: "https://invoicebot.example",
      pricingPublished: false,
      facts: [
        {
          label: "F1",
          id: "fact-1",
          kind: "one_liner",
          text: "InvoiceBot sends payment reminders and stops them when an invoice is paid.",
        },
        {
          label: "F2",
          id: "fact-2",
          kind: "value_prop",
          text: "Works with QuickBooks Online, Xero and Zoho Books.",
        },
        { label: "F3", id: "fact-3", kind: "proof_point", text: "Set up takes 15 minutes." },
        {
          label: "F4",
          id: "fact-4",
          kind: "answer",
          question: "Is there a free trial?",
          text: "Yes, 14 days, no card needed.",
        },
      ],
    },
    angle: { useCase: "Retainer billing reminders", pain: "Two days a month chasing invoices" },
    company: {
      name: "Copperleaf",
      brief: "A marketing agency on monthly retainers.",
      evidence: [
        {
          label: "E1",
          id: "ev-1",
          quote: "We are hiring an accounts receivable assistant.",
          url: "https://copperleaf.example/jobs",
          title: "Careers",
        },
        {
          label: "E2",
          id: "ev-2",
          quote: "Copperleaf serves 40 retainer clients.",
          url: "https://copperleaf.example/about",
          title: "About",
        },
      ],
    },
    contact: {
      name: "Priya Shah",
      title: "Head of Finance",
      timezone: "Europe/London",
      outcomes: [],
    },
    thread: {
      subject: "Chasing retainer invoices",
      messages: [
        {
          label: "M1",
          id: "msg-1",
          from: "us",
          at: "2026-11-02T09:05:00.000Z",
          text: "Hi Priya, worth a 15-minute look next week?",
          summary: "Worth a look?",
          summarised: false,
        },
        {
          label: "M2",
          id: "msg-2",
          from: "them",
          at: "2026-11-05T09:42:00.000Z",
          text: "Chasing invoices takes two days of my month. Does it work with QuickBooks Online?",
          summary: "Asks about QuickBooks Online.",
          summarised: false,
        },
      ],
      colleagues: [],
    },
    triage: {
      intent: "interested",
      summary: "Asks whether it works with QuickBooks Online.",
      questions: [{ label: "Q1", text: "Does it work with QuickBooks Online?" }],
      proposedTimes: [],
    },
    memory: { items: [{ id: "mem-1", text: "Agencies often ask about Xero." }] },
    scheduling: { bookingLink: "https://cal.example/sam" },
    attributes: null,
    account: null,
    trims: [],
    ...overrides,
  };
}

/** An answer that passes every check against `contextFixture()`. */
export function cleanAnswer(overrides: Partial<DraftAnswer> = {}): DraftAnswer {
  return {
    body: "Hi Priya,\n\nYes, InvoiceBot works with QuickBooks Online, and set up takes 15 minutes.\n\nWould a short call help? Pick a time: https://cal.example/sam",
    language: "en",
    next_step: "Book a short call",
    questions: [{ id: "Q1", answered: true, source_layer: "offer" }],
    claims: [
      { text: "InvoiceBot works with QuickBooks Online", about: "product", sources: ["F2"] },
      { text: "set up takes 15 minutes", about: "product", sources: ["F3"] },
    ],
    unanswerable: [],
    ...overrides,
  };
}
