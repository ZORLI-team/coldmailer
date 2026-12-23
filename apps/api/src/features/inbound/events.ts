/**
 * The inbound sync's events (F-025): `message.received`, `message.stored`,
 * `message.skipped`, `thread.matched`, `bounce.detected` and `complaint.received`, under the
 * mailbox's workspace with the run's correlation id and, when an event
 * caused the run, its id as the cause (CL-EVENT-04). The system is the
 * actor. Payloads carry ids, counts and codes only.
 */
import { createEvent, getEvent, type EventInput } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import type { EventRuntime } from "../../events/runtime.ts";
import type { FeedbackType } from "./arf.ts";
import type { BouncedRecipient } from "./dsn.ts";
import type { ThreadPlan } from "./plan.ts";

export interface EventScope {
  readonly runtime: EventRuntime;
  readonly workspaceId: Id<"ws">;
  readonly mailboxId: Id<"mbx">;
  readonly correlationId: string;
  readonly causationId: string | null;
}

type InboundEventType =
  | "message.received"
  | "message.stored"
  | "message.skipped"
  | "thread.matched"
  | "bounce.detected"
  | "complaint.received";

function event(
  scope: EventScope,
  type: InboundEventType,
  subject: string,
  payload: Record<string, unknown>,
): EventInput {
  return createEvent(
    getEvent(type, 1),
    {
      workspaceId: scope.workspaceId,
      subject,
      actor: null,
      correlationId: scope.correlationId,
      causationId: scope.causationId,
      payload: { mailboxId: scope.mailboxId, ...payload },
    },
    { newId: scope.runtime.newId, now: scope.runtime.now },
  );
}

/** A thread took in `messageId` (or opened with it). */
export function threadMatched(scope: EventScope, messageId: Id<"msg">, plan: ThreadPlan) {
  return event(scope, "thread.matched", `thread:${plan.threadId}`, {
    threadId: plan.threadId,
    messageId,
    rule: plan.rule,
    contactId: plan.contactId,
    companyId: plan.companyId,
  });
}

/** The events of one stored message: received (from outside only), stored, matched. */
export function storedEvents(
  scope: EventScope,
  message: { id: Id<"msg">; direction: "inbound" | "outbound"; bounce: boolean },
  plan: ThreadPlan,
): EventInput[] {
  const ids = { messageId: message.id, threadId: plan.threadId, direction: message.direction };
  const subject = `message:${message.id}`;
  return [
    ...(message.direction === "inbound" ? [event(scope, "message.received", subject, ids)] : []),
    event(scope, "message.stored", subject, { ...ids, bounce: message.bounce }),
    threadMatched(scope, message.id, plan),
  ];
}

export function messageSkipped(scope: EventScope, count: number): EventInput {
  return event(scope, "message.skipped", `mailbox:${scope.mailboxId}`, { count });
}

export function bounceDetected(
  scope: EventScope,
  report: { messageId: Id<"msg">; bouncedMessageId: Id<"msg"> },
  recipient: BouncedRecipient & { addressHash: string },
): EventInput {
  return event(scope, "bounce.detected", `message:${report.bouncedMessageId}`, {
    messageId: report.messageId,
    bouncedMessageId: report.bouncedMessageId,
    kind: recipient.kind,
    status: recipient.status,
    recipientHash: recipient.addressHash,
  });
}

/** Someone reported a message as spam; `mailboxId` is the one that sent it, not the one told. */
export function complaintReceived(
  scope: EventScope,
  complaint: {
    complainedMessageId: Id<"msg">;
    mailboxId: Id<"mbx">;
    feedbackType: FeedbackType;
    recipientHash: string;
  },
): EventInput {
  const { complainedMessageId } = complaint;
  return event(scope, "complaint.received", `message:${complainedMessageId}`, { ...complaint });
}
