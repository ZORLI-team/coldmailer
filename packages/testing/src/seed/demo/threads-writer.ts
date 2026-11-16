/**
 * The demo inbox's threads (T-031): each of the example's five threads in
 * the demo mailbox, opened by its cold email, with the prospect's reply in
 * it and the prospect as its participant, linked to the contact and company.
 * Rows as the inbound sync stores them, each message naming its raw copy
 * in R2 (`raw-messages.ts`), which `pnpm seed:demo` writes after the rows
 * (T-037). Rewritten on every seed.
 */
import type { Id } from "@ce/core/ids";
import { inArray, messages, threadParticipants, threads, type ScopedQuery } from "@ce/db";
import { demoRawKey } from "./raw-messages.ts";
import type { DemoMessage, DemoThread } from "./types.ts";
import { DEMO_ACTOR, demoMailboxId, type DemoWriteContext, type DemoWriter } from "./writers.ts";

function domainOf(address: string): string {
  return address.slice(address.lastIndexOf("@") + 1).toLowerCase();
}

/** The RFC 5322 Message-ID a demo message carries, at its sender's domain. */
export function demoRfcMessageId(message: DemoMessage): string {
  return `<${message.id.toLowerCase()}@${domainOf(message.from.email)}>`;
}

function messageRows(thread: DemoThread, workspaceId: string) {
  const [first] = thread.messages;
  const opening = first === undefined ? null : demoRfcMessageId(first);
  return thread.messages.map((message) => {
    const outbound = message.direction === "outbound";
    const rfcMessageId = demoRfcMessageId(message);
    const replyTo = rfcMessageId === opening ? null : opening;
    return {
      id: message.id,
      mailboxId: demoMailboxId(),
      direction: message.direction,
      purpose: outbound ? ("cold" as const) : null,
      status: outbound ? ("sent" as const) : ("received" as const),
      idempotencyKey: `demo:${message.id}`,
      attempts: outbound ? 1 : 0,
      rfcMessageId,
      inReplyTo: replyTo,
      references: replyTo === null ? [] : [replyTo],
      providerMessageId: null,
      providerThreadId: null,
      threadId: thread.id,
      templateId: null,
      subject: replyTo === null ? thread.subject : `Re: ${thread.subject}`,
      fromAddress: message.from.email.toLowerCase(),
      addresses: { to: [message.to.email.toLowerCase()], cc: [] },
      rawKey: demoRawKey(workspaceId, message.id),
      sentAt: Date.parse(message.sentAt),
      failureCode: null,
      requestedBy: outbound ? DEMO_ACTOR : null,
    };
  });
}

function threadRow(thread: DemoThread) {
  const times = thread.messages.map((message) => Date.parse(message.sentAt));
  const inbound = thread.messages
    .filter((message) => message.direction === "inbound")
    .map((message) => Date.parse(message.sentAt));
  const [first] = thread.messages;
  return {
    id: thread.id,
    mailboxId: demoMailboxId(),
    originMessageId: first?.id ?? thread.id,
    startedBy: first?.direction === "inbound" ? ("them" as const) : ("us" as const),
    subject: thread.subject,
    subjectKey: thread.subject.trim().toLowerCase(),
    providerThreadId: null,
    contactId: thread.contactId,
    companyId: thread.companyId,
    lastMessageAt: Math.max(...times),
    lastInboundAt: inbound.length === 0 ? null : Math.max(...inbound),
  };
}

export const threadsWriter: DemoWriter = {
  name: "threads",
  write(context: DemoWriteContext) {
    const { db, workspaceId, data } = context;
    const workspace = db.forWorkspace(workspaceId);
    const threadIds: Id<"thr">[] = data.threads.map((thread) => thread.id);
    const messageIds = data.threads.flatMap((thread) =>
      thread.messages.map((message) => message.id),
    );
    const rows = data.threads.map(threadRow);
    const participants = data.threads.flatMap((thread) => {
      const prospect = thread.messages.find((message) => message.direction === "inbound");
      return prospect === undefined
        ? []
        : [
            {
              threadId: thread.id,
              mailboxId: demoMailboxId(),
              address: prospect.from.email.toLowerCase(),
              role: "to" as const,
            },
          ];
    });
    const queries: ScopedQuery<unknown>[] = [
      workspace.delete(messages, inArray(messages.id, messageIds)),
      workspace.delete(threadParticipants, inArray(threadParticipants.threadId, threadIds)),
      workspace.delete(threads, inArray(threads.id, threadIds)),
      workspace.insert(threads, rows),
      workspace.insert(threadParticipants, participants),
      // One statement per message: D1 binds at most 100 parameters to a statement.
      ...data.threads
        .flatMap((thread) => messageRows(thread, workspaceId))
        .map((row) => workspace.insert(messages, row)),
    ];
    for (const query of queries) context.uow.add(query);
    // The threads, their participants and their messages.
    return rows.length + participants.length + messageIds.length;
  },
};
