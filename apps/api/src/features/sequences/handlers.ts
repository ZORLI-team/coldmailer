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
 * - `bounce.detected` (hard): stops the enrolment whose step bounced;
 * - `credential.connected`, `mailbox.resumed`, `mailbox.health_changed` to
 *   healthy and `domain.checked` passing: enrolments paused because their
 *   mailbox or domain could not send (`sending_blocked`) go on at once
 *   (CR-123); they pause again if it still cannot; so do they when the
 *   workspace turns "Pause all sending" off (`setting.changed`, FLOW-3);
 * - and in `stop-handlers.ts`: `contact.suppressed`, `credential.removed`,
 *   `workspace.archived` and `meeting.booked`.
 *
 * Idempotent: a change applies only to an enrolment still running or
 * waiting, and a reply that was already accounted for holds nothing.
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema, type Id } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { and, enrollments, eq, or, threads, type SelectOptions } from "@ce/db";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import { findMessage } from "../send/store.ts";
import { companyDomainOf, normalizedAddress } from "./company.ts";
import { workerDeps, type SequenceDeps } from "./deps.ts";
import type { StopReason } from "./events.ts";
import { outOfOfficeResumeAt, settledThrough } from "./replies.ts";
import { sendingPauseSection, sendingPaused } from "./settings.ts";
import { findEnrollment } from "./store.ts";
import {
  changeEach,
  pauseEnrollment,
  resumeEnrollment,
  stopEnrollment,
  type ChangeContext,
} from "./transitions.ts";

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

/** The thread's enrolment, and the running ones of the sender and of their company. */
async function partiesOf(
  runtime: EventRuntime,
  workspaceId: Id<"ws">,
  messageId: Id<"msg">,
  threadId: Id<"thr">,
) {
  const message = await findMessage(runtime.db, workspaceId, messageId);
  if (message === null) return null;
  const [thread] = await runtime.db.forWorkspace(workspaceId).select(threads, {
    where: eq(threads.id, threadId),
    limit: 1,
  });
  const sender = normalizedAddress(message.fromAddress);
  const company = companyDomainOf(sender);
  const own =
    thread === undefined ? undefined : eq(enrollments.firstMessageId, thread.originMessageId);
  const contact: SQL | undefined = or(own, eq(enrollments.address, sender));
  return {
    storedAt: message.createdAt,
    contact,
    company: company === null ? undefined : eq(enrollments.companyDomain, company),
    any: or(contact, company === null ? undefined : eq(enrollments.companyDomain, company)),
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
        return await pauseEnrollment(change, row, "reply");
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
          if (row.status !== "paused" || row.pauseReason !== "reply") return null;
          const settled = await settledThrough(runtime.db, row, messageId, seen);
          if (settled === null) return null;
          if (settled.resumeAt !== null && settled.resumeAt > now)
            return await pauseEnrollment(change, row, "out_of_office", {
              resumeAt: settled.resumeAt,
              repliesSeenAt: settled.through,
            });
          return await resumeEnrollment(change, row, settled.through);
        }),
      );
      await wakeAll(deps, context, [...changed]);
    },
  } satisfies EventHandler);
}

const bouncePayload = z.object({
  bouncedMessageId: idSchema("msg"),
  kind: z.enum(["hard", "soft"]),
});
const stepKey = z.string().regex(/^(enr_[0-9A-HJKMNP-TV-Z]{26}):\d+$/);

export function bounceStopper(deps: SequenceDeps = workerDeps): EventHandler {
  return Object.freeze({
    name: SEQUENCE_HANDLERS.bounceStopped,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const payload = parseWith(bouncePayload, event.payload, {
        source: "bounce.detected payload",
      });
      if (payload.kind !== "hard") return;
      const workspaceId = workspaceOf(event);
      const runtime = await deps.runtime();
      const bounced = await findMessage(runtime.db, workspaceId, payload.bouncedMessageId);
      const key = stepKey.safeParse(bounced?.idempotencyKey);
      if (!key.success) return;
      const enrollmentId = key.data.slice(0, key.data.indexOf(":"));
      const row = await findEnrollment(runtime.db, workspaceId, enrollmentId);
      if (row === null) return;
      const change = changeContext(runtime, event, context);
      const stopped = await stopEnrollment(change, row, "bounced", payload.bouncedMessageId);
      if (stopped !== null) await wakeAll(deps, context, [row.id as Id<"enr">]);
    },
  } satisfies EventHandler);
}

const mailboxPayload = z.object({ mailboxId: idSchema("mbx") });
const healthPayload = mailboxPayload.extend({ health: z.string() });
const domainPayload = z.object({ status: z.string() });
const settingPayload = z.object({ section: z.string() });

/**
 * Which enrolments an event frees, or null when it frees none: a mailbox's
 * when it reconnects, resumes or turns healthy; every blocked one in the
 * workspace when a domain passes (a domain's mailboxes are found by address,
 * and a step that still cannot go simply pauses again).
 */
function unblockedBy(event: EventEnvelope): SQL | undefined | null {
  const source = { source: `${event.type} payload` };
  switch (event.type) {
    case "credential.connected":
    case "mailbox.resumed":
      return eq(enrollments.mailboxId, parseWith(mailboxPayload, event.payload, source).mailboxId);
    case "mailbox.health_changed": {
      const payload = parseWith(healthPayload, event.payload, source);
      return payload.health === "healthy" ? eq(enrollments.mailboxId, payload.mailboxId) : null;
    }
    case "domain.checked":
      return parseWith(domainPayload, event.payload, source).status === "passing"
        ? undefined
        : null;
    case "setting.changed":
      return parseWith(settingPayload, event.payload, source).section === sendingPauseSection.key
        ? undefined
        : null;
    default:
      return null;
  }
}

export function sendingUnblocker(deps: SequenceDeps = workerDeps): EventHandler {
  return Object.freeze({
    name: SEQUENCE_HANDLERS.sendingUnblocked,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const where = unblockedBy(event);
      if (where === null) return;
      const runtime = await deps.runtime();
      // Turned back on, the pause holds everyone it held (CR-123, FLOW-3).
      if (await sendingPaused(runtime, context.logger, workspaceOf(event))) return;
      const change = changeContext(runtime, event, context);
      const resumed = await changeEach(
        runtime,
        workspaceOf(event),
        and(where, eq(enrollments.pauseReason, "sending_blocked")),
        (row) => resumeEnrollment(change, row),
      );
      await wakeAll(deps, context, resumed);
    },
  } satisfies EventHandler);
}
