/**
 * The sequence engine's handlers for events that end or pause enrolments
 * wholesale (see `handlers.ts` for the reply and triage handlers):
 *
 * - `contact.suppressed`: stops every enrolment of the address in every
 *   workspace (AC-F023-3), found through the instance-wide address rows;
 * - `credential.removed`: pauses the mailbox's enrolments (AC-F018-4: no
 *   mailbox pools exist before campaigns, so none is moved);
 * - `workspace.archived`: stops the workspace's enrolments (AC-F012-2).
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema, type Id } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { enrollments, eq, inArray, sequenceAddresses } from "@ce/db";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { workerDeps, type SequenceDeps } from "./deps.ts";
import type { StopReason } from "./events.ts";
import { changeContext, SEQUENCE_HANDLERS, wakeAll, workspaceOf } from "./handlers.ts";
import { findEnrollment, type EnrollmentRow } from "./store.ts";
import { changeEach, pauseEnrollment, stopEnrollment } from "./transitions.ts";

const SUPPRESSION_STOPS: Readonly<Record<string, StopReason>> = Object.freeze({
  unsubscribed: "unsubscribed",
  bounced: "bounced",
});
const suppressedPayload = z.object({
  addressHash: z.string().regex(/^[0-9a-f]{64}$/),
  reason: z.string(),
});

export function suppressionStopper(deps: SequenceDeps = workerDeps): EventHandler {
  return Object.freeze({
    name: SEQUENCE_HANDLERS.suppressionStopped,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const payload = parseWith(suppressedPayload, event.payload, {
        source: "contact.suppressed payload",
      });
      const runtime = await deps.runtime();
      const change = changeContext(runtime, event, context);
      const reason = SUPPRESSION_STOPS[payload.reason] ?? "suppressed";
      // The suppression holds in every workspace: the instance rows name each enrolment.
      const named = await runtime.db.forInstance().select(sequenceAddresses, {
        where: eq(sequenceAddresses.addressHash, payload.addressHash),
      });
      const stopped: Id<"enr">[] = [];
      for (const entry of named) {
        const row = await findEnrollment(
          runtime.db,
          entry.enrollmentWorkspaceId as Id<"ws">,
          entry.enrollmentId,
        );
        if (row !== null && (await stopEnrollment(change, row, reason)) !== null)
          stopped.push(row.id as Id<"enr">);
      }
      await wakeAll(deps, context, stopped);
    },
  } satisfies EventHandler);
}

const mailboxPayload = z.object({ mailboxId: idSchema("mbx") });

export function mailboxRemover(deps: SequenceDeps = workerDeps): EventHandler {
  return Object.freeze({
    name: SEQUENCE_HANDLERS.mailboxRemoved,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const { mailboxId } = parseWith(mailboxPayload, event.payload, {
        source: "credential.removed payload",
      });
      const workspaceId = workspaceOf(event);
      const runtime = await deps.runtime();
      const change = changeContext(runtime, event, context);
      const paused = await changeEach(
        runtime,
        workspaceId,
        eq(enrollments.mailboxId, mailboxId),
        (row: EnrollmentRow) => pauseEnrollment(change, row, "mailbox_removed"),
      );
      await wakeAll(deps, context, paused);
    },
  } satisfies EventHandler);
}

const archivedPayload = z.object({ workspaceId: idSchema("ws") });

export function workspaceArchiver(deps: SequenceDeps = workerDeps): EventHandler {
  return Object.freeze({
    name: SEQUENCE_HANDLERS.workspaceArchived,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const { workspaceId } = parseWith(archivedPayload, event.payload, {
        source: "workspace.archived payload",
      });
      const runtime = await deps.runtime();
      const change = changeContext(runtime, event, context);
      const stopped = await changeEach(
        runtime,
        workspaceId,
        inArray(enrollments.status, ["active", "paused"]),
        (row) => stopEnrollment(change, row, "workspace_archived"),
      );
      await wakeAll(deps, context, stopped);
    },
  } satisfies EventHandler);
}
