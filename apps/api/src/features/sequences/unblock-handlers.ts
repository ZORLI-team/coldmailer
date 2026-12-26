/**
 * The sequence engine's handlers for what lets waiting steps go on:
 *
 * - `credential.connected`, `mailbox.resumed`, `mailbox.health_changed` to
 *   healthy and `domain.checked` passing: enrolments paused because their
 *   mailbox or domain could not send (`sending_blocked`) go on at once
 *   (CR-123); they pause again if it still cannot; so do they when the
 *   workspace turns "Pause all sending" off or fills in its compliance
 *   footer (`setting.changed`, FLOW-3, CR-220);
 * - `message.sent`, `send.failed` of a step whose outcome was found out
 *   later (`settled`): its enrolment goes on from it (CR-220).
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema, parseId } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { and, enrollments, eq, type SelectOptions } from "@ce/db";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { stepOf } from "../results/keys.ts";
import { findMessage } from "../send/store.ts";
import { changeEach } from "./change-each.ts";
import { workerDeps, type SequenceDeps } from "./deps.ts";
import { changeContext, SEQUENCE_HANDLERS, wakeAll, workspaceOf } from "./handlers.ts";
import { complianceFooterSection, sendingPauseSection, sendingPaused } from "./settings.ts";
import { resumeEnrollment } from "./transitions.ts";

type SQL = NonNullable<SelectOptions["where"]>;

const mailboxPayload = z.object({ mailboxId: idSchema("mbx") });
const healthPayload = mailboxPayload.extend({ health: z.string() });
const domainPayload = z.object({ status: z.string() });
const settingPayload = z.object({ section: z.string() });

/** Settings that, once changed, may let held steps go: the pause of all sending and the footer. */
const FREEING_SECTIONS: readonly string[] = [sendingPauseSection.key, complianceFooterSection.key];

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
      return FREEING_SECTIONS.includes(parseWith(settingPayload, event.payload, source).section)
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

const settledPayload = z.object({
  messageId: idSchema("msg"),
  settled: z.literal(true).optional(),
});

/** Wakes the enrolment of a step settled by a person or by its copy in the Sent folder. */
export function settledWaker(deps: SequenceDeps = workerDeps): EventHandler {
  return Object.freeze({
    name: SEQUENCE_HANDLERS.stepSettled,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const payload = parseWith(settledPayload, event.payload, {
        source: `${event.type} payload`,
      });
      if (payload.settled !== true) return;
      const runtime = await deps.runtime();
      const message = await findMessage(runtime.db, workspaceOf(event), payload.messageId);
      const step = stepOf(message?.idempotencyKey ?? null);
      if (step !== null) await wakeAll(deps, context, [parseId(step.enrollmentId, "enr")]);
    },
  } satisfies EventHandler);
}
