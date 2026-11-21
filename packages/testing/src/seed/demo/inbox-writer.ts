/**
 * The demo inbox's index (T-034): each demo thread's `inbox_threads` row,
 * its messages' search documents (the migration's trigger indexes the text
 * and clears it from the row) and the demo mailbox's filter counters, as the
 * inbox's handlers leave them after the threads and triage labels. Rows
 * only; rewritten on every seed.
 */
import {
  eq,
  inArray,
  inboxSearchDocuments,
  inboxThreads,
  threadCounters,
  type ScopedQuery,
} from "@ce/db";
import { demoRfcMessageId } from "./threads-writer.ts";
import type { DemoIntent, DemoThread } from "./types.ts";
import { demoMailboxId, type DemoWriteContext, type DemoWriter } from "./writers.ts";

/** Whether the intent table (docs/REFERENCE.md, Triage) drafts a reply for the demo's intents. */
const ASKS_FOR_REPLY: Readonly<Record<DemoIntent, boolean>> = Object.freeze({
  interested: true,
  question: true,
  referral: true,
  not_now: true,
  out_of_office: false,
});

function rowOf(thread: DemoThread) {
  const times = thread.messages.map((message) => Date.parse(message.sentAt));
  const inbound = thread.messages.filter((message) => message.direction === "inbound");
  const latest = thread.messages.reduce((newest, message) =>
    Date.parse(message.sentAt) >= Date.parse(newest.sentAt) ? message : newest,
  );
  const prospect = inbound[0]?.from.email.toLowerCase();
  const theyWroteLast = latest.direction === "inbound";
  return {
    threadId: thread.id,
    mailboxId: demoMailboxId(),
    subject: thread.subject,
    participants: prospect === undefined ? [] : [prospect],
    contactId: thread.contactId,
    companyId: thread.companyId,
    lastActivityAt: Math.max(...times),
    lastInboundAt:
      inbound.length === 0
        ? null
        : Math.max(...inbound.map((message) => Date.parse(message.sentAt))),
    lastDirection: latest.direction,
    latestMessageId: latest.id,
    messageCount: thread.messages.length,
    intent: thread.intent,
    triageStatus: "completed" as const,
    needsReply: theyWroteLast && ASKS_FOR_REPLY[thread.intent],
  };
}

function documentsOf(thread: DemoThread) {
  const [first] = thread.messages;
  return thread.messages.map((message) => ({
    messageId: message.id,
    threadId: thread.id,
    mailboxId: demoMailboxId(),
    subject:
      first === undefined || demoRfcMessageId(message) === demoRfcMessageId(first)
        ? thread.subject
        : `Re: ${thread.subject}`,
    sender: message.from.email.toLowerCase(),
    recipients: message.to.email.toLowerCase(),
    body: message.body,
  }));
}

function countersOf(rows: readonly ReturnType<typeof rowOf>[]) {
  const counts = new Map<string, number>([
    ["all", rows.length],
    ["needs_reply", rows.filter((row) => row.needsReply).length],
    ["needs_review", 0],
  ]);
  for (const row of rows) counts.set(row.intent, (counts.get(row.intent) ?? 0) + 1);
  return [...counts].map(([counter, count]) => ({ mailboxId: demoMailboxId(), counter, count }));
}

export const inboxWriter: DemoWriter = {
  name: "inbox",
  write(context: DemoWriteContext) {
    const { db, workspaceId, data } = context;
    const workspace = db.forWorkspace(workspaceId);
    const rows = data.threads.map(rowOf);
    const documents = data.threads.flatMap(documentsOf);
    const counters = countersOf(rows);
    const queries: ScopedQuery<unknown>[] = [
      workspace.delete(
        inboxSearchDocuments,
        inArray(
          inboxSearchDocuments.messageId,
          documents.map((document) => document.messageId),
        ),
      ),
      workspace.delete(
        inboxThreads,
        inArray(
          inboxThreads.threadId,
          rows.map((row) => row.threadId),
        ),
      ),
      workspace.delete(threadCounters, eq(threadCounters.mailboxId, demoMailboxId())),
      // One statement per row: D1 binds at most 100 parameters to a statement.
      ...rows.map((row) => workspace.insert(inboxThreads, row)),
      ...documents.map((document) => workspace.insert(inboxSearchDocuments, document)),
      workspace.insert(threadCounters, counters),
    ];
    for (const query of queries) context.uow.add(query);
    // The threads' rows, their messages' search documents and the counters.
    return rows.length + documents.length + counters.length;
  },
};
