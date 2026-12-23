/**
 * The results' Workers test harness, on the campaigns' (provisioned
 * workspaces, a launched campaign with a mailbox on a passing domain, a
 * researched contact with a waiting angle, recording Workflows): contacts
 * approved into the campaign through the review API, cold steps and reply
 * drafts written as the send interface writes them, replies as triage
 * labels them, and the events delivered to results' handlers only. No
 * model, Workflow, mail host or DNS is reached. Fake values only.
 */
import { createEvent, getEvent, type EventEnvelope } from "@ce/core/events";
import { newId, type Id } from "@ce/core/ids";
import { angles, asc, eq, messages, outboxEvents } from "@ce/db";
import { env } from "cloudflare:workers";
import { afterAll, beforeAll } from "vitest";
import { deliver } from "../../../events/fixtures/messages.ts";
import { recordingQueues } from "../../../events/fixtures/queues.ts";
import { createHandlerRegistry } from "../../../events/registry.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import { contactWithAngle, clock, db, send } from "../../campaigns/fixtures/campaigns.ts";
import { launchedCampaign } from "../../campaigns/fixtures/campaigns.ts";
import { setResultsClock } from "../http/index.ts";
import {
  angleCounter,
  bounceCounter,
  enrollmentRecorder,
  meetingCounter,
  meetingUncounter,
  replyCounter,
  sendCounter,
  unsubscribeCounter,
} from "../index.ts";

export * from "../../campaigns/fixtures/campaigns.ts";

export const handlerLogs: string[] = [];

/** Puts the harness's fake clock behind the results routes for the file's tests. */
export function useResultsClock(): void {
  let previous: (() => number) | null = null;
  beforeAll(() => {
    previous = setResultsClock(() => clock.now());
  });
  afterAll(() => {
    if (previous !== null) setResultsClock(previous);
  });
}
const registry = createHandlerRegistry()
  .on("enrollment.started", enrollmentRecorder())
  .on("angle.approved", angleCounter())
  .on("message.sent", sendCounter())
  .on("triage.completed", replyCounter())
  .on("unsubscribe.received", unsubscribeCounter())
  .on("bounce.detected", bounceCounter())
  .on("meeting.booked", meetingCounter())
  .on("meeting.cancelled", meetingUncounter());

export function resultsRuntime() {
  return createEventRuntime(env, {
    now: () => clock.now(),
    producers: recordingQueues().producers,
    handlers: registry,
    logSink: (_level, line) => handlerLogs.push(line),
  });
}

const delivered = new Set<string>();

/** Delivers an event to results' handlers, as the queue consumer does. */
export async function handled(event: EventEnvelope) {
  delivered.add(event.id);
  return await deliver(resultsRuntime(), event);
}

/** Delivers the workspace's outbox events of `types` that were not delivered yet. */
export async function handleOutbox(workspaceId: Id<"ws">, types: readonly string[]) {
  const rows = await db()
    .forWorkspace(workspaceId)
    .select(outboxEvents, { orderBy: [asc(outboxEvents.occurredAt), asc(outboxEvents.id)] });
  for (const row of rows)
    if (types.includes(row.type) && !delivered.has(row.id))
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

/** A new event of `type` in the workspace, at the clock's time. */
export function eventOf(workspaceId: Id<"ws">, type: string, payload: Record<string, unknown>) {
  return createEvent(
    getEvent(type),
    { workspaceId, correlationId: newId("cor"), payload },
    { now: () => clock.now() },
  );
}

/** A launched campaign with one approved, enrolled contact, its events handled. */
export async function enrolledInCampaign() {
  const setUp = await launchedCampaign();
  const enrollmentId = await approve(setUp, setUp.contactId);
  return { ...setUp, enrollmentId };
}

/** Approves the contact's angle into the campaign and handles the events it emitted. */
export async function approve(
  setUp: Awaited<ReturnType<typeof launchedCampaign>>,
  contactId: Id<"ct">,
  slots?: Record<string, string>,
): Promise<Id<"enr">> {
  const response = await send("POST", `/v1/review/${contactId}/approve`, setUp.as, {
    runId: setUp.runId,
    campaignId: setUp.campaign.id,
    ...(slots === undefined ? {} : { slots }),
  });
  if (response.status !== 200) throw new Error(`not approved: ${String(response.status)}`);
  const { enrollmentId } = await response.json<{ enrollmentId: Id<"enr"> }>();
  await handleOutbox(setUp.workspaceId, ["enrollment.started", "angle.approved"]);
  return enrollmentId;
}

/** Another contact at the campaign's company with a waiting angle written by `model`. */
export async function anotherContact(
  setUp: Awaited<ReturnType<typeof launchedCampaign>>,
  model: { provider: string; model: string } | null = null,
): Promise<Id<"ct">> {
  const id = await contactWithAngle(
    setUp.workspaceId,
    setUp.companyId,
    setUp.runId,
    setUp.persona.id,
  );
  if (model !== null) await angleWrittenBy(setUp.workspaceId, id, model);
  return id;
}

/** Records that `model` wrote the contact's angle. */
export async function angleWrittenBy(
  workspaceId: Id<"ws">,
  contactId: Id<"ct">,
  model: { provider: string; model: string },
) {
  const data = db();
  await data.batch([
    data.forWorkspace(workspaceId).update(angles, model, eq(angles.contactId, contactId)),
  ]);
}

/** A cold step sent in `threadId` (the send interface's row), and its `message.sent` handled. */
export async function stepSent(
  workspaceId: Id<"ws">,
  step: { enrollmentId: string; position: number; mailboxId: Id<"mbx">; threadId: Id<"thr"> },
) {
  const id = newId("msg");
  await messageRow(workspaceId, {
    id,
    mailboxId: step.mailboxId,
    threadId: step.threadId,
    purpose: "cold",
    idempotencyKey: `${step.enrollmentId}:${String(step.position)}`,
  });
  await handled(
    eventOf(workspaceId, "message.sent", {
      messageId: id,
      mailboxId: step.mailboxId,
      purpose: "cold",
      threadId: step.threadId,
    }),
  );
  return id;
}

export async function messageRow(
  workspaceId: Id<"ws">,
  row: {
    id: Id<"msg">;
    mailboxId: string;
    threadId: string;
    purpose: "cold" | "reply" | null;
    idempotencyKey: string | null;
  },
) {
  const data = db();
  const outbound = row.purpose !== null;
  await data.batch([
    data.forWorkspace(workspaceId).insert(messages, {
      ...row,
      direction: outbound ? "outbound" : "inbound",
      status: outbound ? "sent" : "received",
      attempts: outbound ? 1 : 0,
      rfcMessageId: `<${row.id}@trybrightside.example>`,
      inReplyTo: null,
      references: [],
      providerMessageId: null,
      providerThreadId: null,
      templateId: null,
      subject: "Reminders for 120+ retainers",
      fromAddress: outbound ? "sam@trybrightside.example" : "daniel@northwind.example",
      addresses: { to: [], cc: [] },
      rawKey: null,
      sentAt: outbound ? clock.now() : null,
      failureCode: null,
      requestedBy: outbound ? "system" : null,
    }),
  ]);
}

/** A reply stored in the thread and labelled `intent` by triage, its event handled. */
export async function replyTriaged(
  workspaceId: Id<"ws">,
  reply: { threadId: Id<"thr">; mailboxId: Id<"mbx">; intent: string; messageId?: Id<"msg"> },
) {
  const id = reply.messageId ?? newId("msg");
  if (reply.messageId === undefined)
    await messageRow(workspaceId, {
      id,
      mailboxId: reply.mailboxId,
      threadId: reply.threadId,
      purpose: null,
      idempotencyKey: null,
    });
  await handled(
    eventOf(workspaceId, "triage.completed", {
      messageId: id,
      threadId: reply.threadId,
      mailboxId: reply.mailboxId,
      contactId: null,
      companyId: null,
      intent: reply.intent,
      confidence: null,
      source: "model",
      actions: [],
      reply: "none",
      resumeOn: null,
      followUpOn: null,
    }),
  );
  return id;
}
