/**
 * Approval's event handlers (F-030), registered in `src/events/handlers/index.ts`:
 *
 * - `approval.reply_held` on `draft.approved`: the mailbox's coordinator
 *   holds the reply until the undo window closes (AC-F030-2);
 * - `approval.reply_sent` on `draft.released`: sends it (`send-reply.ts`);
 * - `approval.reminders_started` on `draft.created`: a draft waiting for
 *   approval starts its reminders (AC-F030-4).
 *
 * Idempotent: a hold is one entry per draft, the send's key is
 * `<draft id>:<version>`, and the reminder row is replaced with the same
 * times. Retryable send failures retry the event.
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema, type Id } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { z } from "zod";
import type { WorkerBindings } from "../../config/env.ts";
import { workerEnv } from "../../config/index.ts";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import {
  coordinatorFor,
  type CoordinatorBindings,
} from "../../objects/mailbox-coordinator/client.ts";
import { coordinatorOverrides } from "../../objects/mailbox-coordinator/overrides.ts";
import { isSuppressed } from "../suppression/index.ts";
import { waitingAgain } from "./reminders.ts";
import { sendReleased } from "./send-reply.ts";
import { findApproval } from "./store.ts";

export const APPROVAL_HANDLERS = Object.freeze({
  held: "approval.reply_held",
  sent: "approval.reply_sent",
  reminders: "approval.reminders_started",
});

/** Replies carry no unsubscribe link, so `send` never reads this origin for them. */
const NO_UNSUBSCRIBE_ORIGIN = "https://replies.invalid";

type ApprovalBindings = WorkerBindings & CoordinatorBindings & { MASTER_KEY?: string };

/** The runtime for instance-wide rows; loaded on first use, since the runtime imports this registry. */
async function runtimeOf(env: ApprovalBindings): Promise<EventRuntime> {
  const { createEventRuntime } = await import("../../events/runtime.ts");
  const overrides = coordinatorOverrides();
  return createEventRuntime(env, {
    ...overrides.runtime,
    ...(overrides.now === undefined ? {} : { now: overrides.now }),
  });
}

const ids = {
  draftId: idSchema("drf"),
  threadId: idSchema("thr"),
  mailboxId: idSchema("mbx"),
};
const approvedPayload = z.object({ ...ids, sendAt: z.number().int() });
const releasedPayload = z.object({ ...ids, approvalId: idSchema("evt") });
const createdPayload = z.object({ ...ids, status: z.enum(["needs_approval", "needs_input"]) });

function workspaceOf(event: EventEnvelope): Id<"ws"> {
  return parseWith(idSchema("ws"), event.workspaceId, { source: "event workspace" });
}

export function replyHolder(): EventHandler {
  return Object.freeze({
    name: APPROVAL_HANDLERS.held,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const payload = parseWith(approvedPayload, event.payload, {
        source: "draft.approved payload",
      });
      const approval = await findApproval(context.repository, event.id);
      if (approval?.state !== "pending") return;
      const env = await workerEnv();
      await coordinatorFor(env.MAILBOX_COORDINATOR, payload.mailboxId).holdReply({
        workspaceId: workspaceOf(event),
        mailboxId: payload.mailboxId,
        draftId: payload.draftId,
        approvalId: event.id,
        dueAt: approval.sendAt,
        correlationId: event.correlationId,
      });
    },
  } satisfies EventHandler);
}

export function replySender(): EventHandler {
  return Object.freeze({
    name: APPROVAL_HANDLERS.sent,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const payload = parseWith(releasedPayload, event.payload, {
        source: "draft.released payload",
      });
      // Loaded on first use: send imports the coordinator, which imports approval's holds.
      const { send, sendContextFor } = await import("../send/index.ts");
      const env = await workerEnv();
      const overrides = coordinatorOverrides();
      const sendContext = sendContextFor(
        { ...env, MASTER_KEY: overrides.masterKey ?? env.MASTER_KEY },
        {
          baseUrl: NO_UNSUBSCRIBE_ORIGIN,
          correlationId: event.correlationId,
          runtime: {
            ...overrides.runtime,
            ...(overrides.now === undefined ? {} : { now: overrides.now }),
          },
        },
      );
      const runtime = await runtimeOf(env);
      await sendReleased(
        {
          workspaceId: workspaceOf(event),
          correlationId: event.correlationId,
          repository: context.repository,
          add: (query) => {
            context.add(query);
          },
          emit: (type, subject, body) => {
            context.emit(context.followUp(type, { subject, payload: body }));
          },
          send: (message) => send(sendContext, message),
          hold: (hold) => coordinatorFor(env.MAILBOX_COORDINATOR, hold.mailboxId).holdReply(hold),
          waitAgain: async (draft) => {
            await runtime.db.batch(
              await waitingAgain(runtime, context.logger, draft, context.now()),
            );
          },
          suppressed: (address) => isSuppressed(runtime.db, address),
          now: context.now,
          logger: context.logger,
        },
        payload,
      );
    },
  } satisfies EventHandler);
}

export function reminderStarter(): EventHandler {
  return Object.freeze({
    name: APPROVAL_HANDLERS.reminders,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const payload = parseWith(createdPayload, event.payload, {
        source: "draft.created payload",
      });
      if (payload.status !== "needs_approval") return;
      const runtime = await runtimeOf(await workerEnv());
      const draft = { id: payload.draftId, workspaceId: workspaceOf(event) };
      await runtime.db.batch(await waitingAgain(runtime, context.logger, draft, event.occurredAt));
    },
  } satisfies EventHandler);
}
