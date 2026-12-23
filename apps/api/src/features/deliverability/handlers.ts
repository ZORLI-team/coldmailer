/**
 * What failed deliveries and spam reports set off (CR-169), registered in
 * `src/events/handlers/index.ts`. Both are idempotent (CL-EVENT-03): a
 * problem is kept once per message, person and kind, and the coordinator
 * counts a send's problem once.
 *
 * - `bounce.detected`: the problem is kept for its sending domain, and a
 *   refusal counts toward the mailbox's refusal limit (a hard bounce is
 *   counted by the inbound feature's handler, AC-F021-3).
 * - `complaint.received`: the person is suppressed in every workspace, the
 *   report is kept for its sending domain and counts toward the mailbox's
 *   complaint limit.
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema, isId, newId, type Id } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { eq, messages } from "@ce/db";
import { z } from "zod";
import { workerEnv } from "../../config/index.ts";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { createEventRuntime } from "../../events/runtime.ts";
import { coordinatorFor } from "../../objects/mailbox-coordinator/client.ts";
import { coordinatorOverrides } from "../../objects/mailbox-coordinator/overrides.ts";
import { problemOf } from "./problem.ts";
import { keepProblem } from "./store.ts";

export const DELIVERABILITY_HANDLERS = Object.freeze({
  problemRecorded: "deliverability.problem_recorded",
  complaintHandled: "deliverability.complaint_handled",
});

const recipientHash = z.string().regex(/^[0-9a-f]{64}$/);
const bouncePayload = z.object({
  bouncedMessageId: idSchema("msg"),
  kind: z.enum(["hard", "soft"]),
  status: z.string().nullable(),
  recipientHash,
});
const complaintPayload = z.object({ complainedMessageId: idSchema("msg"), recipientHash });

function causeOf(event: EventEnvelope) {
  const correlationId: Id<"cor"> = isId(event.correlationId, "cor")
    ? event.correlationId
    : newId("cor");
  return { correlationId, causationId: event.id };
}

function workspaceOf(event: EventEnvelope): Id<"ws"> {
  return parseWith(idSchema("ws"), event.workspaceId, { source: "event workspace" });
}

async function runtimeOf() {
  const env = await workerEnv();
  const { runtime, now } = coordinatorOverrides();
  return {
    env,
    runtime: createEventRuntime(env, { ...runtime, ...(now === undefined ? {} : { now }) }),
  };
}

async function sentMessage(context: HandlerContext, id: Id<"msg">) {
  const [row] = await context.repository.select(messages, {
    where: eq(messages.id, id),
    limit: 1,
  });
  return row ?? null;
}

/** Counts the problem against the mailbox that sent the message. */
async function countOnMailbox(
  event: EventEnvelope,
  context: HandlerContext,
  message: { readonly mailboxId: string; readonly idempotencyKey: string | null },
  kind: "refusal" | "complaint",
) {
  if (message.idempotencyKey === null) return;
  const workspaceId = workspaceOf(event);
  // Loaded on first use: the send feature imports the event runtime, which
  // imports this registry, so a static import would be circular.
  const { sendingPolicy } = await import("../send/index.ts");
  const { env, runtime } = await runtimeOf();
  const policy = await sendingPolicy(runtime, context.logger, workspaceId);
  const mailboxId = message.mailboxId as Id<"mbx">;
  await coordinatorFor(env.MAILBOX_COORDINATOR, mailboxId).recordBounce({
    mailboxId,
    workspaceId,
    key: message.idempotencyKey,
    kind,
    policy: policy.pacing,
    ...causeOf(event),
  });
}

export function problemRecorder(): EventHandler {
  return Object.freeze({
    name: DELIVERABILITY_HANDLERS.problemRecorded,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const payload = parseWith(bouncePayload, event.payload, {
        source: "bounce.detected payload",
      });
      const message = await sentMessage(context, payload.bouncedMessageId);
      if (message === null) return;
      const problem = problemOf(payload.kind, payload.status);
      context.add(
        keepProblem(context.repository, message, {
          recipientHash: payload.recipientHash,
          problem,
          status: payload.status,
          occurredAt: event.occurredAt,
        }),
      );
      if (problem === "refused") await countOnMailbox(event, context, message, "refusal");
    },
  } satisfies EventHandler);
}

export function complaintHandler(): EventHandler {
  return Object.freeze({
    name: DELIVERABILITY_HANDLERS.complaintHandled,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const payload = parseWith(complaintPayload, event.payload, {
        source: "complaint.received payload",
      });
      const { addressHashSchema, suppress } = await import("../suppression/index.ts");
      const { runtime } = await runtimeOf();
      // First, and whatever else is known: they are never emailed again.
      await suppress(
        { runtime, logger: context.logger },
        {
          workspaceId: workspaceOf(event),
          addressHash: parseWith(addressHashSchema, payload.recipientHash, {
            source: "complaint.received recipient",
          }),
          reason: "complained",
          contactId: null,
          unsubscribe: null,
          actor: null,
          ...causeOf(event),
        },
      );
      const message = await sentMessage(context, payload.complainedMessageId);
      if (message === null) return;
      context.add(
        keepProblem(context.repository, message, {
          recipientHash: payload.recipientHash,
          problem: "complained",
          status: null,
          occurredAt: event.occurredAt,
        }),
      );
      await countOnMailbox(event, context, message, "complaint");
    },
  } satisfies EventHandler);
}
