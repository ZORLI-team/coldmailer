/**
 * Classification's Workers test harness, on link and open tracking's (a
 * sent message on a workspace with an active tracking domain, requests to
 * its tracking host through the Worker's own `fetch`, a fake clock): the
 * recorded events delivered to the classification handlers only, as the
 * queue consumer would, and a reply stored and triaged as the inbound sync
 * and triage store and label one. Fake hosts and values only.
 */
import { createEvent, getEvent, type EventEnvelope } from "@ce/core/events";
import { newId, type Id } from "@ce/core/ids";
import { asc, eq, messages, outboxEvents, trackingEvents } from "@ce/db";
import { env } from "cloudflare:workers";
import { deliver } from "../../../../events/fixtures/messages.ts";
import { recordingQueues } from "../../../../events/fixtures/queues.ts";
import { createHandlerRegistry } from "../../../../events/registry.ts";
import { createEventRuntime } from "../../../../events/runtime.ts";
import { clock, db, fetchOn } from "../../fixtures/tracking.ts";
import { replyUpgrader, trackingClassifier } from "../handlers.ts";

export * from "../../fixtures/tracking.ts";

export const handlerLogs: string[] = [];

const registry = createHandlerRegistry()
  .on("tracking.open_recorded", trackingClassifier())
  .on("tracking.click_recorded", trackingClassifier())
  .on("triage.completed", replyUpgrader());

const delivered = new Set<string>();

export async function handled(event: EventEnvelope) {
  delivered.add(event.id);
  const runtime = createEventRuntime(env, {
    now: () => clock.now(),
    producers: recordingQueues().producers,
    handlers: registry,
    logSink: (_level, line) => handlerLogs.push(line),
  });
  const result = await deliver(runtime, event);
  // A click inside its burst window is retried: the next `classifyAll` delivers it again.
  if (result.retried) delivered.delete(event.id);
  return result;
}

/** The workspace's outbox events, oldest first. */
export async function outboxOf(workspaceId: Id<"ws">) {
  return await db()
    .forWorkspace(workspaceId)
    .select(outboxEvents, { orderBy: [asc(outboxEvents.occurredAt), asc(outboxEvents.id)] });
}

/** Delivers the workspace's recorded opens and clicks not delivered yet, oldest first. */
export async function classifyAll(workspaceId: Id<"ws">) {
  for (const row of await outboxOf(workspaceId))
    if (row.type.endsWith("_recorded") && !delivered.has(row.id))
      await handled({
        id: row.id as Id<"evt">,
        type: row.type,
        version: row.version,
        occurredAt: row.occurredAt,
        workspaceId,
        subject: row.subject ?? null,
        actor: row.actor ?? null,
        correlationId: row.correlationId,
        causationId: row.causationId ?? null,
        payload: row.payload as Record<string, unknown>,
      });
}

/** The `tracking.classified` events of the workspace, oldest first. */
export async function classifiedOf(workspaceId: Id<"ws">) {
  return (await outboxOf(workspaceId))
    .filter((row) => row.type === "tracking.classified")
    .map((row) => row.payload as Record<string, unknown>);
}

/** The labels of the workspace's opens and clicks, oldest first. */
export async function labelsOf(workspaceId: Id<"ws">) {
  const rows = await db()
    .forWorkspace(workspaceId)
    .select(trackingEvents, {
      orderBy: [asc(trackingEvents.occurredAt), asc(trackingEvents.id)],
    });
  return rows.map((row) => ({
    kind: row.kind,
    linkPosition: row.linkPosition,
    label: row.label,
    reason: row.labelReason,
  }));
}

/** Requests `path` on the tracking host as a client with this user agent. */
export function hit(
  host: string,
  path: string,
  client: { userAgent?: string; method?: string } = {},
) {
  const headers: Record<string, string> = { "cf-connecting-ip": "198.51.100.23" };
  if (client.userAgent !== undefined) headers["user-agent"] = client.userAgent;
  return fetchOn(`https://${host}${path}`, { method: client.method ?? "GET", headers });
}

/** A reply to `messageId` stored in its thread, as the inbound sync stores one. */
export async function storedReply(
  workspaceId: Id<"ws">,
  answered: { id: string; mailboxId: string; rfcMessageId: string },
  options: { inReplyTo?: boolean; threadId?: Id<"thr"> } = {},
) {
  const id = newId("msg");
  const threadId = options.threadId ?? newId("thr");
  const database = db();
  await database.batch([
    database.forWorkspace(workspaceId).insert(messages, {
      id,
      mailboxId: answered.mailboxId,
      direction: "inbound",
      purpose: null,
      status: "received",
      idempotencyKey: null,
      attempts: 0,
      rfcMessageId: `<${crypto.randomUUID()}@northwind.example>`,
      inReplyTo: options.inReplyTo === false ? null : answered.rfcMessageId,
      references: [answered.rfcMessageId],
      providerMessageId: null,
      providerThreadId: null,
      threadId,
      templateId: null,
      subject: "Re: payments",
      fromAddress: "priya@northwind.example",
      addresses: { to: ["sam@outreach.example"], cc: [] },
      rawKey: null,
      sentAt: null,
      failureCode: null,
      requestedBy: null,
    }),
  ]);
  return { id, threadId };
}

/** The sent message's row. */
export async function messageRow(workspaceId: Id<"ws">, id: string) {
  const [row] = await db()
    .forWorkspace(workspaceId)
    .select(messages, { where: eq(messages.id, id) });
  if (row === undefined) throw new Error("no such message");
  return row;
}

/** `triage.completed` for the reply with `intent`, handled. */
export async function triaged(
  workspaceId: Id<"ws">,
  reply: { id: Id<"msg">; threadId: Id<"thr"> },
  mailboxId: string,
  intent: string,
) {
  const event = createEvent(
    getEvent("triage.completed"),
    {
      workspaceId,
      subject: `message:${reply.id}`,
      correlationId: newId("cor"),
      payload: {
        messageId: reply.id,
        threadId: reply.threadId,
        mailboxId,
        contactId: null,
        companyId: null,
        intent,
        confidence: 0.9,
        source: "model",
        actions: [],
        reply: "none",
        resumeOn: null,
        followUpOn: null,
      },
    },
    { now: () => clock.now() },
  );
  return await handled(event);
}

/** Puts the sent message in a thread, as `message.sent`'s threader does; answers the thread. */
export async function threaded(workspaceId: Id<"ws">, messageId: string): Promise<Id<"thr">> {
  const threadId = newId("thr");
  const database = db();
  await database.batch([
    database.forWorkspace(workspaceId).update(messages, { threadId }, eq(messages.id, messageId)),
  ]);
  return threadId;
}
