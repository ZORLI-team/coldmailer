/**
 * The send interface's events (F-024): `send.requested`, `send.blocked`,
 * `message.sent` and `send.failed`, with the request's actor, correlation
 * and causation ids passed through (CL-EVENT-04). Payloads carry ids, the
 * caller's idempotency key and codes, never an address or content.
 */
import { createEvent, getEvent, type EventInput } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import type { EventRuntime } from "../../events/runtime.ts";
import type { ParsedOutboundMessage, SendBlockReason } from "./model.ts";

function event(
  runtime: EventRuntime,
  message: ParsedOutboundMessage,
  type: "send.requested" | "send.blocked" | "message.sent" | "send.failed",
  subject: string,
  payload: Record<string, unknown>,
): EventInput {
  return createEvent(
    getEvent(type, 1),
    {
      workspaceId: message.workspaceId,
      subject,
      actor: message.actor,
      correlationId: message.correlationId,
      causationId: message.causationId,
      payload: { mailboxId: message.mailboxId, ...payload },
    },
    { newId: runtime.newId, now: runtime.now },
  );
}

export function sendRequested(
  runtime: EventRuntime,
  message: ParsedOutboundMessage,
  messageId: Id<"msg">,
  attempt: number,
): EventInput {
  return event(runtime, message, "send.requested", `message:${messageId}`, {
    messageId,
    purpose: message.purpose,
    idempotencyKey: message.idempotencyKey,
    attempt,
  });
}

export function sendBlocked(
  runtime: EventRuntime,
  message: ParsedOutboundMessage,
  reason: SendBlockReason,
  code: string,
): EventInput {
  return event(runtime, message, "send.blocked", `mailbox:${message.mailboxId}`, {
    purpose: message.purpose,
    idempotencyKey: message.idempotencyKey,
    reason,
    code,
  });
}

export function messageSent(
  runtime: EventRuntime,
  message: ParsedOutboundMessage,
  messageId: Id<"msg">,
): EventInput {
  return event(runtime, message, "message.sent", `message:${messageId}`, {
    messageId,
    purpose: message.purpose,
    threadId: message.thread?.threadId ?? null,
  });
}

export function sendFailed(
  runtime: EventRuntime,
  message: ParsedOutboundMessage,
  failure: { messageId: Id<"msg">; code: string; retryable: boolean; attempt: number },
): EventInput {
  return event(runtime, message, "send.failed", `message:${failure.messageId}`, failure);
}
