/**
 * The sequence engine's handlers for events that end or pause enrolments
 * wholesale (see `handlers.ts` for the reply and triage handlers):
 *
 * - `contact.suppressed`: stops every enrolment of the address in every
 *   workspace (AC-F023-3), found through the instance-wide address rows;
 * - `credential.removed`: moves each of the mailbox's enrolments to another
 *   mailbox of its campaign's pool that can send (AC-F018-4, CR-059), or
 *   pauses it (`mailbox_removed`) when it has no campaign or none is left;
 * - `workspace.archived`: stops the workspace's enrolments (AC-F012-2);
 * - `meeting.booked`: stops the enrolments of who booked and of everyone
 *   at their company (CR-158). A cancelled meeting starts nothing again.
 */
import { isAppError } from "@ce/core/errors";
import type { EventEnvelope } from "@ce/core/events";
import { idSchema, type Id } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { enrollments, eq, inArray, sequenceAddresses } from "@ce/db";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { workerDeps, type SequenceDeps } from "./deps.ts";
import type { StopReason } from "./events.ts";
import { enrollmentsOf, peopleOf } from "../bookings/party.ts";
import { findMeeting } from "../bookings/read.ts";
import { usableMailbox } from "../mailboxes/index.ts";
import { campaignOfEnrollment, poolMailbox } from "./campaign.ts";
import { changeContext, SEQUENCE_HANDLERS, wakeAll, workspaceOf } from "./handlers.ts";
import { findEnrollment, type EnrollmentRow } from "./store.ts";
import {
  moveEnrollment,
  pauseEnrollment,
  stopEnrollment,
  type ChangeContext,
} from "./transitions.ts";
import { changeEach } from "./change-each.ts";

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

/** Whether a mailbox can send now; a refusal of `usableMailbox` is a no. */
async function canSend(change: ChangeContext, workspaceId: Id<"ws">, mailboxId: Id<"mbx">) {
  try {
    await usableMailbox(change.runtime.db, workspaceId, mailboxId);
    return true;
  } catch (error) {
    if (isAppError(error)) return false;
    throw error;
  }
}

/** Moves the enrolment to its campaign's pool, or pauses it when nowhere is left. */
async function rehome(
  change: ChangeContext,
  workspaceId: Id<"ws">,
  row: EnrollmentRow,
  removed: Id<"mbx">,
) {
  // Its own campaign's pool, never a newer campaign's of the same sequence (CR-139).
  const own = await campaignOfEnrollment(change.runtime.db, workspaceId, row);
  const campaign = own?.status === "archived" ? null : own;
  const target =
    campaign === null
      ? null
      : await poolMailbox(change.runtime.db, workspaceId, campaign.id, {
          except: removed,
          usable: (id) => canSend(change, workspaceId, id),
        });
  if (campaign !== null && target !== null)
    return await moveEnrollment(change, row, { campaignId: campaign.id, mailboxId: target });
  // A reply or out-of-office pause is kept, not overwritten: when it ends, the step
  // finds the mailbox gone and waits for the pool then (CR-139).
  if (
    row.status === "paused" &&
    (row.pauseReason === "reply" || row.pauseReason === "out_of_office")
  )
    return null;
  return await pauseEnrollment(change, row, "mailbox_removed");
}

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
        (row: EnrollmentRow) => rehome(change, workspaceId, row, mailboxId),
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

const meetingPayload = z.object({ meetingId: idSchema("mtg") });

export function meetingStopper(deps: SequenceDeps = workerDeps): EventHandler {
  return Object.freeze({
    name: SEQUENCE_HANDLERS.meetingStopped,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const { meetingId } = parseWith(meetingPayload, event.payload, {
        source: "meeting.booked payload",
      });
      const workspaceId = workspaceOf(event);
      const runtime = await deps.runtime();
      const repository = runtime.db.forWorkspace(workspaceId);
      const meeting = await findMeeting(repository, meetingId);
      // Cancelled before this ran: nothing is booked, so nothing stops.
      if (meeting?.status !== "booked") return;
      const change = changeContext(runtime, event, context);
      const stopped = await changeEach(
        runtime,
        workspaceId,
        enrollmentsOf(await peopleOf(repository, meeting)),
        (row) => stopEnrollment(change, row, "meeting_booked"),
      );
      await wakeAll(deps, context, stopped);
    },
  } satisfies EventHandler);
}
