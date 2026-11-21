/**
 * Threads for the inbox's tests, stored as the inbound sync stores them
 * (rows, outside participants, raw copies in local R2) and labelled as
 * triage labels them, with the Worker's own handler registry run on their
 * `thread.matched` and triage events, as the queues would. Fake values only.
 */
import { createEvent, getEvent, type EventInput } from "@ce/core/events";
import { newId, type Id } from "@ce/core/ids";
import {
  asc,
  eq,
  inboxThreads,
  messages,
  threadCounters,
  threadParticipants,
  threads,
  triageResults,
} from "@ce/db";
import { newMessage } from "@ce/testing/fixtures/mime";
import { env } from "cloudflare:workers";
import { expect } from "vitest";
import { deliver } from "../../../events/fixtures/messages.ts";
import { testRuntime } from "../../../events/fixtures/runtime.ts";
import { handlers } from "../../../events/handlers/index.ts";
import { database } from "./inbox.ts";

export interface MailSpec {
  readonly direction: "inbound" | "outbound";
  readonly from: string;
  readonly to: string;
  readonly at: number;
  readonly text: string;
}

export interface StoredThread {
  readonly threadId: Id<"thr">;
  readonly mailboxId: Id<"mbx">;
  readonly messageIds: Id<"msg">[];
  /** The `thread.matched` events the inbound sync emitted, one per message. */
  readonly matched: EventInput[];
}

function matched(
  workspaceId: Id<"ws">,
  threadId: Id<"thr">,
  mailboxId: Id<"mbx">,
  messageId: Id<"msg">,
) {
  return createEvent(getEvent("thread.matched"), {
    workspaceId,
    subject: `thread:${threadId}`,
    correlationId: newId("cor"),
    payload: {
      threadId,
      messageId,
      mailboxId,
      rule: "references",
      contactId: null,
      companyId: null,
    },
  });
}

/** A thread as the inbound sync leaves it: rows, outside participants and raw copies in R2. */
export async function storedThread(
  workspaceId: Id<"ws">,
  mailbox: { id: Id<"mbx">; address: string },
  subject: string,
  mail: readonly MailSpec[],
  extra: { companyId?: Id<"co"> | null } = {},
): Promise<StoredThread> {
  const threadId = newId("thr");
  const ids = mail.map(() => newId("msg"));
  const db = database();
  const repository = db.forWorkspace(workspaceId);
  const outside = [
    ...new Set(mail.map((each) => (each.direction === "inbound" ? each.from : each.to))),
  ];
  const inbound = mail.filter((each) => each.direction === "inbound").map((each) => each.at);
  const rows = await Promise.all(
    mail.map(async (each, at) => {
      const id = ids[at] ?? newId("msg");
      const fixture = newMessage({
        from: { name: each.from, address: each.from },
        to: { name: each.to, address: each.to },
        subject: at === 0 ? subject : `Re: ${subject}`,
        text: each.text,
        at: each.at,
      });
      const rawKey = `raw/${workspaceId}/${id}.eml`;
      await env.BLOBS.put(rawKey, fixture.raw);
      return {
        id,
        mailboxId: mailbox.id,
        direction: each.direction,
        purpose: each.direction === "outbound" ? ("cold" as const) : null,
        status: each.direction === "outbound" ? ("sent" as const) : ("received" as const),
        idempotencyKey: `test:${id}`,
        attempts: 1,
        rfcMessageId: fixture.messageId,
        inReplyTo: null,
        references: [],
        providerMessageId: null,
        providerThreadId: null,
        threadId,
        templateId: null,
        subject: at === 0 ? subject : `Re: ${subject}`,
        fromAddress: each.from,
        addresses: { to: [each.to], cc: [] },
        rawKey,
        sentAt: each.at,
        failureCode: null,
        requestedBy: null,
      };
    }),
  );
  await db.batch([
    repository.insert(threads, {
      id: threadId,
      mailboxId: mailbox.id,
      originMessageId: ids[0] ?? threadId,
      startedBy: mail[0]?.direction === "inbound" ? "them" : "us",
      subject,
      subjectKey: subject.toLowerCase(),
      providerThreadId: null,
      contactId: null,
      companyId: extra.companyId ?? null,
      lastMessageAt: Math.max(...mail.map((each) => each.at)),
      lastInboundAt: inbound.length === 0 ? null : Math.max(...inbound),
    }),
    repository.insert(
      threadParticipants,
      outside.map((address) => ({ threadId, mailboxId: mailbox.id, address, role: "to" as const })),
    ),
    ...rows.map((row) => repository.insert(messages, row)),
  ]);
  return {
    threadId,
    mailboxId: mailbox.id,
    messageIds: ids,
    matched: ids.map((id) => matched(workspaceId, threadId, mailbox.id, id)),
  };
}

/** The triage row and event of a thread's reply, as triage writes them. */
export async function labelled(
  workspaceId: Id<"ws">,
  thread: StoredThread,
  label: { intent: string | null; status: "completed" | "needs_review"; messageId?: Id<"msg"> },
): Promise<EventInput> {
  const messageId = label.messageId ?? thread.messageIds.at(-1) ?? newId("msg");
  const db = database();
  await db.batch([
    db.forWorkspace(workspaceId).insert(triageResults, {
      messageId,
      threadId: thread.threadId,
      mailboxId: thread.mailboxId,
      status: label.status,
      intent: label.intent,
      confidence: label.status === "completed" ? 0.9 : 0.4,
      source: label.status === "completed" ? "model" : null,
      reviewReason: label.status === "completed" ? null : "low_confidence",
      summary: "Asks what it costs.",
      details: null,
      actions: [],
      promptVersion: "triage.classify.v1",
    }),
  ]);
  const ids = {
    messageId,
    threadId: thread.threadId,
    mailboxId: thread.mailboxId,
    contactId: null,
    companyId: null,
  };
  return label.status === "completed"
    ? createEvent(getEvent("triage.completed"), {
        workspaceId,
        subject: `message:${messageId}`,
        correlationId: newId("cor"),
        payload: {
          ...ids,
          intent: label.intent,
          confidence: 0.9,
          source: "model",
          actions: [],
          reply: "full",
          resumeOn: null,
          followUpOn: null,
        },
      })
    : createEvent(getEvent("triage.needs_review"), {
        workspaceId,
        subject: `message:${messageId}`,
        correlationId: newId("cor"),
        payload: { ...ids, reason: "low_confidence", intent: label.intent, confidence: 0.4 },
      });
}

/** Runs the Worker's handlers on each event, as the queue would; every one is acknowledged. */
export async function consume(events: readonly EventInput[]) {
  const { runtime, queues } = testRuntime(handlers);
  for (const event of events) {
    const outcome = await deliver(runtime, event);
    expect(outcome, event.type).toMatchObject({ acked: true, retried: false });
  }
  return queues;
}

/** The workspace's inbox rows and counters, for assertions. */
export async function inboxOf(workspaceId: Id<"ws">) {
  const repository = database().forWorkspace(workspaceId);
  const [rows, counters] = await Promise.all([
    repository.select(inboxThreads, { orderBy: [asc(inboxThreads.lastActivityAt)] }),
    repository.select(threadCounters, { orderBy: [asc(threadCounters.counter)] }),
  ]);
  const counts = (mailboxId: string) =>
    Object.fromEntries(
      counters
        .filter((row) => row.mailboxId === mailboxId && row.count !== 0)
        .map((row) => [row.counter, row.count]),
    );
  return { rows, counters, counts };
}

export async function threadRow(workspaceId: Id<"ws">, threadId: Id<"thr">) {
  const [row] = await database()
    .forWorkspace(workspaceId)
    .select(inboxThreads, { where: eq(inboxThreads.threadId, threadId) });
  return row;
}
