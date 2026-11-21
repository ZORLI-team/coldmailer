/**
 * The demo inbox's reply drafts (T-035): a draft for each demo reply whose
 * intent asks for one, as drafting stores them. Priya's, Lena's and Tom's
 * passed every check and wait for approval; Daniel's claims Xero support,
 * which no offer fact backs yet, so its second try failed too and it needs
 * the owner's input. The out-of-office reply gets none. Bodies carry no
 * signature (`send` adds it). Rewritten on every seed.
 */
import { createIdFactory, type Id } from "@ce/core/ids";
import { draftVersions, drafts, inArray, type DraftAnswerDetails } from "@ce/db";
import { DEMO_EPOCH } from "./build.ts";
import type { DemoIntent, DemoThread } from "./types.ts";
import { demoMailboxId, type DemoWriteContext, type DemoWriter } from "./writers.ts";

const PROMPT_VERSION = "drafting.reply.v1";
const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

interface DemoDraftVersion {
  body: (first: string) => string;
  nextStep: string;
  claims: DraftAnswerDetails["claims"];
  failedChecks: string[];
}

interface DemoDraft {
  mode: "full" | "short";
  versions: DemoDraftVersion[];
}

const XERO_BODY = (first: string) =>
  `Hi ${first},\n\nIt works with Xero as well as QuickBooks. It reads your invoices there and stops each reminder the moment a client pays.\n\nHappy to show you on a 15-minute call next week.`;

const XERO: DemoDraftVersion = {
  body: XERO_BODY,
  nextStep: "A 15-minute call next week",
  claims: [{ text: "It works with Xero as well as QuickBooks", about: "product", sources: [] }],
  failedChecks: ["product_claim_unmatched"],
};

const DRAFTS: Readonly<Partial<Record<DemoIntent, DemoDraft>>> = Object.freeze({
  interested: {
    mode: "full",
    versions: [
      {
        body: (first) =>
          `Hi ${first},\n\nYes, InvoiceBot works with QuickBooks Online. It reads your invoices there and stops each reminder the moment a client pays, so whoever takes the new role starts without the chasing.\n\nWould Tuesday or Wednesday next week suit you for 15 minutes?`,
        nextStep: "A 15-minute call next week",
        claims: [
          { text: "chasing retainer invoices takes two days", about: "prospect", sources: ["M2"] },
          {
            text: "stops each reminder the moment a client pays",
            about: "product",
            sources: ["F1"],
          },
        ],
        failedChecks: [],
      },
    ],
  },
  question: { mode: "full", versions: [XERO, XERO] },
  referral: {
    mode: "short",
    versions: [
      {
        body: (first) => `Thank you, ${first}. I will write to Arjun directly.`,
        nextStep: "Write to Arjun",
        claims: [],
        failedChecks: [],
      },
    ],
  },
  not_now: {
    mode: "short",
    versions: [
      {
        body: (first) => `Thanks, ${first}. I will write again in early January.`,
        nextStep: "Write again in January",
        claims: [],
        failedChecks: [],
      },
    ],
  },
});

function draftIdOf(index: number): Id<"drf"> {
  const fill = 20 + index;
  return createIdFactory({ now: () => DEMO_EPOCH, random: (bytes) => bytes.fill(fill) })("drf");
}

function rowsOf(thread: DemoThread, index: number, offerId: string) {
  const draft = DRAFTS[thread.intent];
  const reply = thread.messages.filter((message) => message.direction === "inbound").at(-1);
  if (draft === undefined || reply === undefined) return null;
  const first = reply.from.name.split(" ")[0] ?? reply.from.name;
  const id = draftIdOf(index);
  const last = draft.versions.at(-1);
  const failed = last?.failedChecks ?? [];
  return {
    draft: {
      id,
      threadId: thread.id,
      mailboxId: demoMailboxId(),
      messageId: reply.id,
      basisAt: Date.parse(reply.sentAt),
      contactId: thread.contactId,
      companyId: thread.companyId,
      intent: thread.intent,
      replyMode: draft.mode,
      status: failed.length === 0 ? ("needs_approval" as const) : ("needs_input" as const),
      statusReason: failed.length === 0 ? null : "check_failed",
      version: draft.versions.length,
      failedChecks: failed,
      outdatedAt: null,
    },
    versions: draft.versions.map((version, at) => ({
      draftId: id,
      version: at + 1,
      attempt: at + 1,
      status: version.failedChecks.length === 0 ? ("passed" as const) : ("failed" as const),
      body: version.body(first),
      details: {
        language: "en",
        nextStep: version.nextStep,
        questions: [],
        claims: version.claims,
        unanswerable: [],
        // M labels cite the prospect's reply, F labels the offer's facts.
        sources: Object.fromEntries(
          version.claims
            .flatMap((claim) => claim.sources)
            .map((label) => [label, label.startsWith("M") ? reply.id : offerId]),
        ),
      },
      failedChecks: version.failedChecks,
      trims: [],
      instruction: null,
      provider: "workers-ai",
      model: MODEL,
      promptVersion: PROMPT_VERSION,
      requestedBy: "system",
    })),
  };
}

export const draftsWriter: DemoWriter = {
  name: "drafts",
  write(context: DemoWriteContext) {
    const { db, workspaceId, data } = context;
    const workspace = db.forWorkspace(workspaceId);
    const written = data.threads.flatMap((thread, index) => {
      const rows = rowsOf(thread, index, data.offer.id);
      return rows === null ? [] : [rows];
    });
    const ids = data.threads.map((_, index) => draftIdOf(index));
    context.uow.add(workspace.delete(draftVersions, inArray(draftVersions.draftId, ids)));
    context.uow.add(workspace.delete(drafts, inArray(drafts.id, ids)));
    for (const rows of written) {
      context.uow.add(workspace.insert(drafts, rows.draft));
      context.uow.add(workspace.insert(draftVersions, rows.versions));
    }
    return written.reduce((sum, rows) => sum + 1 + rows.versions.length, 0);
  },
};
