/**
 * Drafting's Workers test harness, on triage's (local D1 and R2, a fake
 * clock, recording queues, the fake SMTP and IMAP servers and the fake model
 * server behind a fake Workers AI binding): a prospect's reply is read,
 * triaged with a scripted label and drafted with scripted answers. Model
 * answers are told apart by their system prompt. The offer and company
 * layers come from sources a test defines, as offers and research will.
 * No test reaches Workers AI, a model provider or a real mail host.
 */
import type { Id } from "@ce/core/ids";
import { asc, draftVersions, drafts, eq } from "@ce/db";
import type { ChatRequest } from "@ce/testing/models";
import { afterEach } from "vitest";
import { draftingSources, type SourceAnswers } from "../context/sources.ts";
import {
  connectedSmtp,
  db,
  later,
  provisionedWorkspace,
  replyTo,
  runHandlers,
  sendCold,
  server,
  useTriage,
  type ReadableMailbox,
  type SentCold,
} from "../../triage/fixtures/triage.ts";

export {
  clock,
  db,
  eventsOfType,
  later,
  logs,
  modelCalls,
  modelsContext,
  queues,
  replyTo,
  runHandlers,
  server,
  usageRows,
} from "../../triage/fixtures/triage.ts";

const removers: (() => void)[] = [];

export function useDrafting(): void {
  useTriage();
  afterEach(() => {
    for (const remove of removers.splice(0)) remove();
  });
}

/** Defines a source for this test only, as a later feature would for its layer. */
export function defineSource<Layer extends keyof SourceAnswers>(
  layer: Layer,
  answer: SourceAnswers[Layer] | null,
): void {
  removers.push(draftingSources.define(layer, `test-${layer}`, () => Promise.resolve(answer)));
}

const asks = (marker: string) => (request: ChatRequest) =>
  JSON.stringify(request.messages).includes(marker);
const isTriage = asks("You label replies");
const isDrafting = asks("You draft replies");

export function triageAnswer(overrides: Record<string, unknown> = {}) {
  return {
    intent: "interested",
    confidence: 0.93,
    summary: "Asks whether it works with QuickBooks Online.",
    questions: ["Does it work with QuickBooks Online?"],
    proposed_times: [],
    return_date: null,
    referral: null,
    follow_up_date: null,
    language: "en",
    ...overrides,
  };
}

/** A draft that passes every check against `offerFacts()` and `companyFacts()`. */
export function draftAnswer(overrides: Record<string, unknown> = {}) {
  return {
    body: "Hi Priya,\n\nThanks for the quick reply. Yes, InvoiceBot works with QuickBooks Online and stops each reminder the moment a client pays.\n\nWould a short call next week work? You can pick a time here: https://cal.example/sam/intro",
    language: "en",
    next_step: "Book a short call",
    questions: [{ id: "Q1", answered: true, source_layer: "offer" }],
    claims: [
      { text: "InvoiceBot works with QuickBooks Online", about: "product", sources: ["F2"] },
      { text: "chasing invoices is part of the role", about: "prospect", sources: ["M2"] },
    ],
    unanswerable: [],
    ...overrides,
  };
}

export function offerFacts(): SourceAnswers["offer"] {
  return {
    name: "InvoiceBot",
    productUrl: "https://invoicebot.example",
    pricingPublished: false,
    facts: [
      {
        id: "fact-1",
        kind: "one_liner",
        text: "InvoiceBot sends payment reminders and stops them when an invoice is paid.",
      },
      {
        id: "fact-2",
        kind: "value_prop",
        text: "Works with QuickBooks Online, Xero and Zoho Books.",
      },
      {
        id: "fact-3",
        kind: "answer",
        question: "How much does it cost?",
        text: "Pricing is shared on a call.",
      },
    ],
  };
}

export function companyFacts(): SourceAnswers["company"] {
  return {
    name: "Copperleaf",
    brief: "A 60-person marketing agency on monthly retainers.",
    evidence: [
      {
        id: "ev-1",
        quote: "We are hiring an accounts receivable assistant.",
        url: "https://copperleaf.example/jobs",
        title: "Careers",
      },
    ],
  };
}

/** Scripts the triage label of the next reply. */
export function labelAs(overrides: Record<string, unknown> = {}): void {
  server.reply({ match: isTriage, content: triageAnswer(overrides) });
}

/** Scripts the drafting model's next answers, in order. */
export function draftWith(...answers: Record<string, unknown>[]): void {
  for (const content of answers) server.reply({ match: isDrafting, content });
}

export interface RepliedThread {
  readonly workspaceId: Id<"ws">;
  readonly mailbox: ReadableMailbox;
  readonly cold: SentCold;
}

export const REPLY =
  "Thanks. Chasing retainer invoices is part of that role. Does it work with QuickBooks Online?";

/** A cold email, the prospect's reply read and triaged; `triage.completed` waits to be handled. */
export async function triagedReply(
  text = REPLY,
  label: Record<string, unknown> = {},
): Promise<RepliedThread> {
  const workspaceId = (await provisionedWorkspace()).workspaceId;
  const mailbox = await connectedSmtp(workspaceId);
  const cold = await sendCold(mailbox);
  later();
  await replyTo(mailbox, cold, text, { quote: "Hi Priya, are you hiring?" });
  labelAs(label);
  await runHandlers(workspaceId, ["message.stored"]);
  return { workspaceId, mailbox, cold };
}

/** Runs the drafting handler (and the inbox's) on the waiting `triage.completed` events. */
export async function draftNow(workspaceId: Id<"ws">) {
  return await runHandlers(workspaceId, ["triage.completed"]);
}

export async function draftRows(workspaceId: Id<"ws">) {
  return await db()
    .forWorkspace(workspaceId)
    .select(drafts, { orderBy: [asc(drafts.createdAt), asc(drafts.id)] });
}

export async function versionRows(workspaceId: Id<"ws">, draftId: string) {
  return await db()
    .forWorkspace(workspaceId)
    .select(draftVersions, {
      where: eq(draftVersions.draftId, draftId),
      orderBy: [asc(draftVersions.version)],
    });
}

/** The drafting model calls this test made. */
export function draftingCalls() {
  return server.calls.filter((call) => JSON.stringify(call.body).includes("You draft replies"));
}
