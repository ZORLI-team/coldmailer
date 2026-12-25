// T-035: assembling the drafting context (AC-F029-1): the ten layers in
// their order, built from the mailbox, its signature, the thread, its triage
// row and the sources later features define, and trimmed from the bottom of
// the layer list up, only where docs/REFERENCE.md allows, until it fits.
import { EVIDENCE_TOP_K, MEMORY_TOP_K, THREAD_FULL_MESSAGES } from "@ce/core/constants";
import { newId, type Id } from "@ce/core/ids";
import { desc, eq, messages, resourceScopes, signatures, threads } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { ownerKeyOf } from "../send/library.ts";
import { buildContext } from "./context/build.ts";
import type { DraftingContext } from "./context/layers.ts";
import { createDraftingSources } from "./context/sources.ts";
import { fitContext } from "./context/trim.ts";
import { contextFixture } from "./fixtures/context.ts";
import { clock, db, triagedReply, useDrafting } from "./fixtures/drafting.ts";
import { renderContext } from "./context/render.ts";

useDrafting();

function headings(text: string): number[] {
  return [...text.matchAll(/^## (\d+) /gm)].map((match) => Number(match[1]));
}

/** A context with more of everything than fits: six messages, eight evidence, three answers, memory. */
function crowded(): DraftingContext {
  const base = contextFixture();
  const messages = Array.from({ length: THREAD_FULL_MESSAGES * 2 }, (_, at) => ({
    label: `M${String(at + 1)}`,
    id: `msg-${String(at + 1)}`,
    from: at % 2 === 0 ? ("us" as const) : ("them" as const),
    at: new Date(Date.UTC(2026, 10, 2 + at)).toISOString(),
    text: `Message ${String(at + 1)}. ${"A long paragraph about retainers. ".repeat(20)}`,
    summary: `Summary of message ${String(at + 1)}.`,
    summarised: false,
  }));
  const evidence = Array.from({ length: EVIDENCE_TOP_K + 3 }, (_, at) => ({
    label: `E${String(at + 1)}`,
    id: `ev-${String(at + 1)}`,
    quote: `Quote ${String(at + 1)} from their site.`,
    url: null,
    title: null,
  }));
  return {
    ...base,
    offer: {
      name: "InvoiceBot",
      productUrl: null,
      pricingPublished: false,
      facts: [
        { label: "F1", id: "fact-1", kind: "value_prop", text: "Works with QuickBooks Online." },
        {
          label: "F2",
          id: "fact-2",
          kind: "answer",
          question: "Does it work with QuickBooks?",
          text: "Yes.",
        },
        {
          label: "F3",
          id: "fact-3",
          kind: "answer",
          question: "Is there a free trial?",
          text: "Yes, 14 days.",
        },
        {
          label: "F4",
          id: "fact-4",
          kind: "answer",
          question: "Where is data stored?",
          text: "In the EU.",
        },
      ],
    },
    company: { name: "Copperleaf", brief: null, evidence },
    thread: { ...base.thread, messages },
    memory: { items: [{ id: "mem-1", text: "Saved fact. ".repeat(50) }] },
  };
}

describe("the context layers", () => {
  it("AC-F029-1 renders rules, voice, offer facts, angle, company, contact, thread, triage, memory and scheduling in order", () => {
    const text = renderContext(contextFixture());
    expect(headings(text)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(text).toContain("## 1 Rules\n- You write as Sam Rivera <sam@invoicebot.example>");
    expect(text).toContain("Write in their language: en.");
    expect(text).toContain("Never write: circle back");
    expect(text).toContain("F4 [approved answer] Q: Is there a free trial? A: Yes, 14 days");
    expect(text).toContain(
      'E2:\n<untrusted label="E2">\nPage: About\nCopperleaf serves 40 retainer clients.',
    );
    // CR-139: the company's name and brief come from its pages, so they are quoted too.
    expect(text).toContain('<untrusted label="company">\nName: ');
    expect(text).toContain('<untrusted label="contact">\nName: Priya Shah\nTitle: Head of Finance');
    expect(text).toContain('M2 theirs, 2026-11-05T09:42:00.000Z:\n<untrusted label="M2">');
    expect(text).toContain('Q1: <untrusted label="Q1">');
    expect(text).toContain("Booking link: https://cal.example/sam");
    const empty = renderContext(
      contextFixture({ offer: null, angle: null, company: null, memory: null }),
    );
    expect(headings(empty)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(empty).toContain("None saved: make no claim about the product.");
  });

  it("AC-F029-1 trims memory first, then older messages, then evidence, then answers, and nothing else", () => {
    const full = crowded();
    const length = (context: DraftingContext) => renderContext(context).length;
    expect(fitContext(full, length(full)).trims).toEqual([]);

    const noMemory = fitContext(full, length(full) - 1);
    expect(noMemory.trims).toEqual(["memory"]);
    expect(noMemory.memory).toBeNull();

    const summarised = fitContext(full, length(noMemory) - 1);
    expect(summarised.trims).toEqual(["memory", "thread"]);
    expect(summarised.thread.messages.map((entry) => entry.summarised)).toEqual([
      ...Array<boolean>(THREAD_FULL_MESSAGES).fill(true),
      ...Array<boolean>(THREAD_FULL_MESSAGES).fill(false),
    ]);
    expect(renderContext(summarised)).toContain("M1 ours, 2026-11-02T00:00:00.000Z (summary):");

    const topEvidence = fitContext(full, length(summarised) - 1);
    expect(topEvidence.trims).toEqual(["memory", "thread", "company"]);
    expect(topEvidence.company?.evidence.map((item) => item.label)).toEqual(
      Array.from({ length: EVIDENCE_TOP_K }, (_, at) => `E${String(at + 1)}`),
    );

    const smallest = fitContext(full, 0);
    expect(smallest.trims).toEqual(["memory", "thread", "company", "offer"]);
    // Only the answer matching the prospect's QuickBooks question is kept; facts stay.
    expect(smallest.offer?.facts.map((fact) => fact.label)).toEqual(["F1", "F2"]);
    for (const layer of ["rules", "voice", "angle", "contact", "triage", "scheduling"] as const)
      expect(smallest[layer]).toEqual(full[layer]);
  });
});

describe("building the context", () => {
  it("AC-F029-1 reads the mailbox, signature, thread, triage and sources, and keeps MEMORY_TOP_K items", async () => {
    const { workspaceId, mailbox } = await triagedReply();
    const repository = db().forWorkspace(workspaceId);
    await repository.insert(signatures, {
      id: newId("sig"),
      mailboxId: mailbox.mailboxId,
      userId: null,
      ownerKey: ownerKeyOf(mailbox.mailboxId, null),
      text: "Sam Rivera\nInvoiceBot",
    });
    const [thread] = await repository.select(threads);
    const sources = createDraftingSources();
    sources.define("memory", "test", () =>
      Promise.resolve({
        items: Array.from({ length: MEMORY_TOP_K + 2 }, (_, at) => ({
          id: `m${String(at)}`,
          text: "A fact.",
        })),
      }),
    );
    sources.define("contact", "nobody", () => Promise.resolve(null));
    const built = await buildContext(
      { repository, blobs: env.BLOBS, sources },
      {
        workspaceId,
        mailboxId: mailbox.mailboxId,
        threadId: thread?.id as Id<"thr">,
        messageId: (await latestInbound(workspaceId)) as Id<"msg">,
        intent: "interested",
        mode: "full",
      },
    );
    const { context } = built;
    expect(context.rules).toMatchObject({
      senderAddress: mailbox.address,
      // Whoever writes answers in the language they wrote in.
      language: null,
      mode: "full",
    });
    expect(context.voice.signature).toBe("Sam Rivera\nInvoiceBot");
    expect(context.contact).toEqual({
      name: "Priya Shah",
      title: null,
      timezone: null,
      outcomes: [],
    });
    expect(context.thread.messages.map((entry) => [entry.label, entry.from])).toEqual([
      ["M1", "us"],
      ["M2", "them"],
    ]);
    expect(context.thread.messages[1]?.text).toContain("Does it work with QuickBooks Online?");
    expect(context.thread.messages[1]?.text).not.toContain("are you hiring");
    expect(context.triage.questions).toEqual([
      { label: "Q1", text: "Does it work with QuickBooks Online?" },
    ]);
    expect(context.memory?.items).toHaveLength(MEMORY_TOP_K);
    expect(context.offer).toBeNull();
    expect(context.scheduling).toEqual({ bookingLink: null });
  });

  it("AC-F029-1 CL-SEC-05 summarises colleagues' threads from this and shared mailboxes, never a private one", async () => {
    const { workspaceId, mailbox } = await triagedReply();
    const database = db();
    const repository = database.forWorkspace(workspaceId);
    const [thread] = await repository.select(threads);
    const companyId = newId("co");
    const shared = newId("mbx");
    const personal = newId("mbx");
    const colleague = (mailboxId: string, subject: string, at: number) => ({
      id: newId("thr"),
      mailboxId,
      originMessageId: newId("msg"),
      startedBy: "us" as const,
      subject,
      subjectKey: subject.toLowerCase(),
      providerThreadId: null,
      contactId: null,
      companyId,
      lastMessageAt: at,
      lastInboundAt: null,
    });
    const now = clock.now();
    await database.batch([
      repository.update(threads, { companyId }, eq(threads.id, thread?.id ?? "")),
      repository.insert(threads, [
        colleague(mailbox.mailboxId, "Same mailbox", now - 3),
        colleague(shared, "Shared mailbox", now - 2),
        colleague(personal, "Private mailbox", now - 1),
      ]),
      repository.insert(resourceScopes, [
        {
          resourceType: "mailbox",
          resourceId: shared,
          ownerId: "a".repeat(24),
          scope: "shared",
          state: "active",
        },
        {
          resourceType: "mailbox",
          resourceId: personal,
          ownerId: "b".repeat(24),
          scope: "personal",
          state: "active",
        },
      ]),
    ]);
    const built = await buildContext(
      { repository, blobs: env.BLOBS, sources: createDraftingSources() },
      {
        workspaceId,
        mailboxId: mailbox.mailboxId,
        threadId: thread?.id as Id<"thr">,
        messageId: (await latestInbound(workspaceId)) as Id<"msg">,
        intent: "interested",
        mode: "full",
      },
    );
    expect(built.context.thread.colleagues.map((each) => [each.subject, each.summary])).toEqual([
      ["Shared mailbox", "No reply yet."],
      ["Same mailbox", "No reply yet."],
    ]);
  });
});

async function latestInbound(workspaceId: Id<"ws">): Promise<string> {
  const [row] = await db()
    .forWorkspace(workspaceId)
    .select(messages, {
      where: eq(messages.direction, "inbound"),
      orderBy: [desc(messages.createdAt)],
      limit: 1,
    });
  return row?.id ?? "";
}
