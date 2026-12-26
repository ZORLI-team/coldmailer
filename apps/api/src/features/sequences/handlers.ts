/**
 * The sequence engine's event handlers (F-032), registered in
 * `src/events/handlers/index.ts`. Each changes the enrolments the event is
 * about (each change committed with its own event) and then wakes their
 * Workflows, which read the rows again before any step (AC-F032-2):
 *
 * - `message.received`: a reply holds the next step of the thread's
 *   enrolment and of every running enrolment of its sender and company,
 *   until triage says what to do (AC-F032-3, AC-F032-5);
 * - `triage.completed`: `stop_company` stops the company, `stop_contact`
 *   the contact, `pause_contact` pauses it until the day after the return
 *   date (OUT_OF_OFFICE_PAUSE_DAYS without one) once no earlier reply
 *   holding it waits for triage; held enrolments that nothing stopped or
 *   paused go on;
 * - in `unblock-handlers.ts`: what lets steps held for sending go on;
 * - in `bounce-stop.ts`: `bounce.detected`;
 * - and in `stop-handlers.ts`: `contact.suppressed`, `credential.removed`,
 *   `workspace.archived` and `meeting.booked`.
 *
 * Idempotent: a change applies only to an enrolment still running or
 * waiting, and a reply that was already accounted for holds nothing.
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema, type Id } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { enrollments, eq, inArray, or, threads, type SelectOptions } from "@ce/db";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import { findMessage } from "../send/store.ts";
import { companyDomainOf } from "./company.ts";
import { workerDeps, type SequenceDeps } from "./deps.ts";
import type { StopReason } from "./events.ts";
import { outOfOfficeResumeAt, settledThrough } from "./replies.ts";
import {
  accountForReplies,
  holdForReply,
  pauseEnrollment,
  resumeEnrollment,
  stopEnrollment,
  type ChangeContext,
} from "./transitions.ts";
import { changeEach } from "./change-each.ts";
import { normalizeAddress } from "../suppression/address.ts";

type SQL = NonNullable<SelectOptions["where"]>;

export const SEQUENCE_HANDLERS = Object.freeze({
  replyHeld: "sequences.reply_held",
  triageApplied: "sequences.triage_applied",
  bounceStopped: "sequences.bounce_stopped",
  suppressionStopped: "sequences.suppression_stopped",
  mailboxRemoved: "sequences.mailbox_removed",
  workspaceArchived: "sequences.workspace_archived",
  meetingStopped: "sequences.meeting_stopped",
  sendingUnblocked: "sequences.sending_unblocked",
  stepSettled: "sequences.step_settled",
});

export const workspaceOf = (event: EventEnvelope): Id<"ws"> =>
  parseWith(idSchema("ws"), event.workspaceId, { source: "event workspace" });

export function changeContext(
  runtime: EventRuntime,
  event: EventEnvelope,
  context: HandlerContext,
) {
  return {
    runtime,
    logger: context.logger,
    cause: { correlationId: event.correlationId, causationId: event.id, actor: null },
  } satisfies ChangeContext;
}

export async function wakeAll(
  deps: SequenceDeps,
  context: HandlerContext,
  ids: readonly Id<"enr">[],
) {
  if (ids.length === 0) return;
  const runs = await deps.runs(context.logger);
  for (const id of ids) await runs.wake(id);
}

/**
 * The thread's enrolment, and the running ones of the sender and of their
 * company. A reply from another address of theirs also speaks for the
 * address and company that were written to (CR-220).
 */
async function partiesOf(
  runtime: EventRuntime,
  workspaceId: Id<"ws">,
  messageId: Id<"msg">,
  threadId: Id<"thr">,
) {
  const message = await findMessage(runtime.db, workspaceId, messageId);
  if (message === null) return null;
  const workspace = runtime.db.forWorkspace(workspaceId);
  const [thread] = await workspace.select(threads, { where: eq(threads.id, threadId), limit: 1 });
  const [written] =
    thread === undefined
      ? []
      : await workspace.select(enrollments, {
          where: eq(enrollments.firstMessageId, thread.originMessageId),
          limit: 1,
        });
  const sender = normalizeAddress(message.fromAddress);
  const addresses = new Set([sender, ...(written === undefined ? [] : [written.address])]);
  const companies = new Set(
    [companyDomainOf(sender), written?.companyDomain ?? null].filter((domain) => domain !== null),
  );
  const contact: SQL | undefined = inArray(enrollments.address, [...addresses]);
  return {
    storedAt: message.createdAt,
    contact,
    any:
      companies.size === 0
        ? contact
        : or(contact, inArray(enrollments.companyDomain, [...companies])),
  };
}

const messagePayload = z.object({
  messageId: idSchema("msg"),
  threadId: idSchema("thr"),
});

export function replyHolder(deps: SequenceDeps = workerDeps): EventHandler {
  return Object.freeze({
    name: SEQUENCE_HANDLERS.replyHeld,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const payload = parseWith(messagePayload, event.payload, {
        source: "message.received payload",
      });
      const workspaceId = workspaceOf(event);
      const runtime = await deps.runtime();
      const parties = await partiesOf(runtime, workspaceId, payload.messageId, payload.threadId);
      if (parties === null) return;
      const change = changeContext(runtime, event, context);
      const held = await changeEach(runtime, workspaceId, parties.any, async (row) => {
        if (row.repliesSeenAt >= parties.storedAt) return null;
        if (row.status === "paused" && row.pauseReason === "mailbox_removed") return null;
        return await holdForReply(change, row);
      });
      await wakeAll(deps, context, held);
    },
  } satisfies EventHandler);
}

const triagePayload = messagePayload.extend({
  intent: z.string(),
  actions: z.array(z.string()),
  resumeOn: z.iso.date().nullable(),
});

export function triageApplier(deps: SequenceDeps = workerDeps): EventHandler {
  return Object.freeze({
    name: SEQUENCE_HANDLERS.triageApplied,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const payload = parseWith(triagePayload, event.payload, {
        source: "triage.completed payload",
      });
      const workspaceId = workspaceOf(event);
      const runtime = await deps.runtime();
      const parties = await partiesOf(runtime, workspaceId, payload.messageId, payload.threadId);
      if (parties === null) return;
      const change = changeContext(runtime, event, context);
      const { actions, intent } = payload;
      const seen = parties.storedAt;
      const contactStop: StopReason = intent === "unsubscribe" ? "unsubscribed" : "replied";
      const messageId = payload.messageId;
      const changed = new Set<Id<"enr">>();
      const collect = (ids: readonly Id<"enr">[]) => {
        for (const id of ids) changed.add(id);
      };

      if (actions.includes("stop_company")) {
        collect(
          await changeEach(runtime, workspaceId, parties.any, (row) =>
            stopEnrollment(change, row, "company_replied", messageId),
          ),
        );
      } else if (actions.includes("stop_contact")) {
        collect(
          await changeEach(runtime, workspaceId, parties.contact, (row) =>
            stopEnrollment(change, row, contactStop, messageId),
          ),
        );
      } else if (actions.includes("pause_contact")) {
        collect(
          await changeEach(runtime, workspaceId, parties.contact, async (row) => {
            const resumeAt = outOfOfficeResumeAt(seen, payload.resumeOn, row.timeZone);
            // The pause starts only once no earlier reply holding them still waits for
            // triage or stops them, or it would hide that reply; until then they stay
            // held, and the last of those replies' triage starts it (AC-F032-5).
            const settled = await settledThrough(runtime.db, row, messageId, seen);
            if (settled === null) return null;
            return await pauseEnrollment(change, row, "out_of_office", {
              resumeAt: Math.max(resumeAt, settled.resumeAt ?? resumeAt),
              repliesSeenAt: settled.through,
            });
          }),
        );
      }
      // Whatever the reply did not stop or pause goes on: it held them only for triage,
      // once no other reply holding them still waits for triage or stops them (AC-F032-5),
      // after the out-of-office pause one of those replies asked of their contact, if any.
      const now = runtime.now();
      collect(
        await changeEach(runtime, workspaceId, parties.any, async (row) => {
          const held = row.status === "paused" && row.pauseReason === "reply";
          if (!held && row.repliesSeenAt >= seen) return null;
          const settled = await settledThrough(runtime.db, row, messageId, seen);
          if (settled === null) return null;
          if (!held) {
            // Triaged before `message.received` was handled: that holds nobody now (CR-220).
            await accountForReplies(change, row, settled.through);
            return null;
          }
          const awayUntil = Math.max(settled.resumeAt ?? 0, row.resumeAt ?? 0);
          if (awayUntil > now)
            return await pauseEnrollment(change, row, "out_of_office", {
              resumeAt: awayUntil,
              repliesSeenAt: settled.through,
            });
          return await resumeEnrollment(change, row, settled.through);
        }),
      );
      await wakeAll(deps, context, [...changed]);
    },
  } satisfies EventHandler);
}
