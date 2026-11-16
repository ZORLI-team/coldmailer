/**
 * The sequence engine's test records: enrolments as stored, the thread a
 * first email opened and replies stored in it as the inbound sync stores
 * them, events as their features commit them, handlers run as the queue
 * consumer runs them, and the enrolment events in the outbox. Fake values only.
 */
import { createEvent, getEvent, type EventEnvelope } from "@ce/core/events";
import { newId, type Id } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { and, asc, enrollments, eq, messages, outboxEvents, threads } from "@ce/db";
import type { EventHandler } from "../../../events/registry.ts";
import { runHandler, type HandlerOutcome } from "../../../events/run-handler.ts";
import { runtime } from "../../../objects/mailbox-coordinator/fixtures/coordinator.ts";
import { clock, db } from "../../send/fixtures/send.ts";
import { findEnrollment, type EnrollmentRow } from "../store.ts";

export const logs: string[] = [];
export const logger = createLogger({
  correlationId: newId("cor"),
  sink: (_level, line) => logs.push(line),
});

export async function enrollmentNow(row: EnrollmentRow): Promise<EnrollmentRow> {
  const found = await findEnrollment(db(), row.workspaceId as Id<"ws">, row.id);
  if (found === null) throw new Error("the enrolment is gone");
  return found;
}

/** The thread the enrolment's first email opened, as the `message.sent` handler opens it. */
export async function threadOf(row: EnrollmentRow): Promise<Id<"thr">> {
  const current = await enrollmentNow(row);
  if (current.firstMessageId === null) throw new Error("no first email yet");
  const database = db();
  const workspace = database.forWorkspace(row.workspaceId as Id<"ws">);
  const [found] = await workspace.select(threads, {
    where: eq(threads.originMessageId, current.firstMessageId),
  });
  if (found !== undefined) return found.id as Id<"thr">;
  const id = newId("thr");
  await database.batch([
    workspace.insert(threads, {
      id,
      mailboxId: current.mailboxId,
      originMessageId: current.firstMessageId,
      startedBy: "us",
      subject: current.threadSubject ?? "",
      subjectKey: (current.threadSubject ?? "").toLowerCase(),
      providerThreadId: null,
      contactId: null,
      companyId: null,
      lastMessageAt: clock.now(),
      lastInboundAt: null,
    }),
  ]);
  return id;
}

/** A message from `from` stored in the thread, as the inbound sync stores it. */
export async function storeReply(
  workspaceId: Id<"ws">,
  mailboxId: string,
  threadId: Id<"thr">,
  from: string,
): Promise<Id<"msg">> {
  const id = newId("msg");
  const database = db();
  await database.batch([
    database.forWorkspace(workspaceId).insert(messages, {
      id,
      mailboxId,
      direction: "inbound",
      purpose: null,
      status: "received",
      idempotencyKey: `sync:${mailboxId}:${id}`,
      attempts: 0,
      rfcMessageId: `<${id.toLowerCase()}@prospect.example>`,
      inReplyTo: null,
      references: [],
      providerMessageId: null,
      providerThreadId: null,
      threadId,
      templateId: null,
      subject: "Re: hello",
      fromAddress: from,
      addresses: { to: [], cc: [] },
      rawKey: null,
      sentAt: clock.now(),
      failureCode: null,
      requestedBy: null,
    }),
  ]);
  return id;
}

/** Stores a reply from the enrolment's contact in its thread. */
export async function replyTo(row: EnrollmentRow, from: string = row.address) {
  const threadId = await threadOf(row);
  const messageId = await storeReply(row.workspaceId as Id<"ws">, row.mailboxId, threadId, from);
  return { threadId, messageId };
}

/** An event as its feature commits it. */
export function eventOf(
  type: string,
  workspaceId: Id<"ws"> | null,
  payload: Record<string, unknown>,
  correlationId: string = newId("cor"),
): EventEnvelope {
  return createEvent(
    getEvent(type),
    { workspaceId, subject: "test", actor: null, correlationId, causationId: null, payload },
    { newId, now: () => clock.now() },
  );
}

/** Runs one handler for one event as the queue consumer would. */
export async function handle(handler: EventHandler, event: EventEnvelope): Promise<HandlerOutcome> {
  return await runHandler(runtime(), event, handler, 1, logger);
}

/** The workspace's enrolment events, oldest first. */
export async function enrollmentEvents(workspaceId: Id<"ws">) {
  const rows = await db()
    .forWorkspace(workspaceId)
    .select(outboxEvents, { orderBy: [asc(outboxEvents.occurredAt), asc(outboxEvents.id)] });
  return rows.filter((row) => row.type.startsWith("enrollment."));
}

/** The workspace's enrolments of the address. */
export async function enrollmentsOf(workspaceId: Id<"ws">, address: string) {
  return await db()
    .forWorkspace(workspaceId)
    .select(enrollments, { where: and(eq(enrollments.address, address)) });
}
