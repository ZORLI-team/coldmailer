/**
 * Drafting's Workers test harness, on triage's (local D1 and R2, a fake
 * clock, recording queues, the fake SMTP and IMAP servers) and the task
 * API's: a prospect's reply is read, labelled and answered by a scripted
 * agent (./agent.ts). The offer and company layers come from sources a test
 * defines, as offers and research do. No test reaches a real mail host.
 */
import type { Id } from "@ce/core/ids";
import { asc, draftVersions, drafts, eq } from "@ce/db";
import { afterAll, afterEach, beforeAll } from "vitest";
import { setInboxClock } from "../../inbox/http/context.ts";
import { useMailboxesApi } from "../../mailboxes/fixtures/mailboxes-api.ts";
import { useTasksOnly } from "../../tasks/fixtures/tasks-api.ts";
import { setTasksClock } from "../../tasks/index.ts";
import {
  clock,
  connectedSmtp,
  db,
  later,
  provisionedWorkspace,
  replyTo,
  sendCold,
  useTriage,
  type ReadableMailbox,
  type SentCold,
} from "../../triage/fixtures/triage.ts";
import { draftingSources, type SourceAnswers } from "../context/sources.ts";
import {
  forgetScript,
  labelAs,
  runHandlers,
  type ScriptedAnswer,
  type ScriptedLabel,
} from "./agent.ts";

export {
  clock,
  db,
  eventsOfType,
  later,
  logs,
  queues,
  replyTo,
} from "../../triage/fixtures/triage.ts";
export { draftWith, labelAs, OWNER, runHandlers } from "./agent.ts";

const removers: (() => void)[] = [];

export function useDrafting(): void {
  useMailboxesApi();
  // After the API's, so that the mail servers are triage's.
  useTriage();
  useTasksOnly();
  // The mail harness has a clock of its own, which everything here goes by.
  const previous: { tasks?: () => number; inbox?: () => number } = {};
  beforeAll(() => {
    previous.tasks = setTasksClock(() => clock.now());
    previous.inbox = setInboxClock(() => clock.now());
  });
  afterAll(() => {
    if (previous.tasks !== undefined) setTasksClock(previous.tasks);
    if (previous.inbox !== undefined) setInboxClock(previous.inbox);
  });
  afterEach(() => {
    forgetScript();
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

/** An answer that passes every check against `offerFacts()` and `companyFacts()`. */
export function draftAnswer(overrides: Partial<ScriptedAnswer> = {}): ScriptedAnswer {
  return {
    body: "Hi Priya,\n\nThanks for the quick reply. Yes, InvoiceBot works with QuickBooks Online and stops each reminder the moment a client pays.\n\nWould a short call next week work? You can pick a time here: https://cal.example/sam/intro",
    facts: [
      { fact: "InvoiceBot works with QuickBooks Online", label: "F2" },
      { fact: "chasing invoices is part of the role", label: "M2" },
    ],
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
  label: Partial<ScriptedLabel> = {},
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
