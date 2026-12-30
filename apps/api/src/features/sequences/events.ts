/**
 * The enrolment events (F-032), made as the catalog defines them: subject
 * `enrollment:<id>`, the chain's correlation id, and the event that caused
 * the change, when one did.
 */
import { createEvent, getEvent, type EventInput } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import type { EventRuntime } from "../../events/runtime.ts";
import { workspaceOf, type EnrollmentRow } from "./store.ts";

/** Why the change happened: the chain it belongs to and who caused it. */
export interface Cause {
  readonly correlationId: string;
  readonly causationId: string | null;
  /** A user id, or null for the system. */
  readonly actor: string | null;
}

/** Why an enrolment stopped: the reasons `enrollment.stopped` lists. */
export const STOP_REASONS = Object.freeze([
  "replied",
  "company_replied",
  "unsubscribed",
  "suppressed",
  "bounced",
  "mailbox_unhealthy",
  "domain_not_ready",
  "content_invalid",
  "send_failed",
  "workspace_archived",
  "stopped_by_person",
  "expired",
  "not_started",
  // Only in `enrollment.stopped` version 2 (campaigns, T-053), so version 1's readers are unchanged.
  "address_not_enrollable",
  "do_not_contact",
  // Only in version 3 (CR-158).
  "meeting_booked",
  // Only in version 4 (CR-169).
  "not_delivered",
  // Only in version 5 (CR-260).
  "campaign_ended",
] as const);
export type StopReason = (typeof STOP_REASONS)[number];

/** The reasons version 1 of `enrollment.stopped` cannot carry; they go as version 2. */
const STOP_REASONS_V2_ONLY: readonly StopReason[] = Object.freeze([
  "address_not_enrollable",
  "do_not_contact",
]);

/** The first version of `enrollment.stopped` that carries `reason`. */
function stoppedVersion(reason: StopReason): number {
  if (reason === "campaign_ended") return 5;
  if (reason === "not_delivered") return 4;
  if (reason === "meeting_booked") return 3;
  return STOP_REASONS_V2_ONLY.includes(reason) ? 2 : 1;
}

export const PAUSE_REASONS = Object.freeze([
  "reply",
  "out_of_office",
  "mailbox_removed",
  "sending_blocked",
] as const);
export type PauseReason = (typeof PAUSE_REASONS)[number];

function enrollmentEvent(
  runtime: EventRuntime,
  type: string,
  row: EnrollmentRow,
  cause: Cause,
  payload: Record<string, unknown>,
  version = 1,
): EventInput {
  return createEvent(
    getEvent(type, version),
    {
      workspaceId: workspaceOf(row),
      subject: `enrollment:${row.id}`,
      actor: cause.actor,
      correlationId: cause.correlationId,
      causationId: cause.causationId,
      payload: {
        enrollmentId: row.id,
        sequenceId: row.sequenceId,
        mailboxId: row.mailboxId,
        ...payload,
      },
    },
    { newId: runtime.newId, now: runtime.now },
  );
}

export function enrollmentStarted(runtime: EventRuntime, row: EnrollmentRow, cause: Cause) {
  return enrollmentEvent(runtime, "enrollment.started", row, cause, {
    sequenceVersion: row.sequenceVersion,
    contactId: row.contactId,
    companyId: row.companyId,
  });
}

export function enrollmentStopped(
  runtime: EventRuntime,
  row: EnrollmentRow,
  cause: Cause,
  reason: StopReason,
  messageId: Id<"msg"> | null,
) {
  return enrollmentEvent(
    runtime,
    "enrollment.stopped",
    row,
    cause,
    { reason, stepsSent: row.stepsSent, messageId },
    stoppedVersion(reason),
  );
}

export function enrollmentCompleted(runtime: EventRuntime, row: EnrollmentRow, cause: Cause) {
  return enrollmentEvent(runtime, "enrollment.completed", row, cause, {
    stepsSent: row.stepsSent,
  });
}

export function enrollmentPaused(
  runtime: EventRuntime,
  row: EnrollmentRow,
  cause: Cause,
  reason: PauseReason,
  resumeAt: number | null,
) {
  return enrollmentEvent(runtime, "enrollment.paused", row, cause, { reason, resumeAt });
}

export function enrollmentResumed(runtime: EventRuntime, row: EnrollmentRow, cause: Cause) {
  return enrollmentEvent(runtime, "enrollment.resumed", row, cause, { stepsSent: row.stepsSent });
}

/** The enrolment now sends from another mailbox of its campaign's pool (version 1). */
export function enrollmentMoved(
  runtime: EventRuntime,
  row: EnrollmentRow,
  cause: Cause,
  move: { campaignId: string; fromMailboxId: string },
) {
  return enrollmentEvent(runtime, "enrollment.moved", row, cause, {
    campaignId: move.campaignId,
    fromMailboxId: move.fromMailboxId,
  });
}
