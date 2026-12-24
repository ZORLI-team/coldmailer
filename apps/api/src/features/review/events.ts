/**
 * The review queue's events (F-041), made as the catalog defines them:
 * `angle.approved`, `angle.rejected` and `angle.rejection_undone`
 * (subject `contact:<id>`) and
 * `calibration.marked` (subject `company:<id>`). Ids and choices only;
 * the email's words stay in the rows.
 */
import { createEvent, getEvent, type EventInput } from "@ce/core/events";
import type { Id, IdFactory } from "@ce/core/ids";

/** Why a person turns a contact down, as `angle.rejected` v1 lists them. */
export const REJECT_REASONS = Object.freeze([
  "not_a_fit",
  "wrong_person",
  "already_customer",
] as const);
export type RejectReason = (typeof REJECT_REASONS)[number];

/** A person's call on a calibration sample company, as `calibration.marked` v1 lists them. */
export const CALIBRATION_MARKS = Object.freeze(["fit", "not_fit"] as const);
export type CalibrationMark = (typeof CALIBRATION_MARKS)[number];

export interface ReviewEventContext {
  readonly newId: IdFactory;
  readonly now: () => number;
  readonly actor: string;
  readonly correlationId: string;
}

/** The angle a decision is about: its contact and run, and what it was written for. */
export interface AngleRef {
  readonly contactId: string;
  readonly companyId: string;
  readonly personaId: string;
  readonly personaVersion: number;
  readonly runId: string;
}

function eventOf(
  context: ReviewEventContext,
  workspaceId: Id<"ws">,
  type: string,
  subject: string,
  payload: Record<string, unknown>,
): EventInput {
  return createEvent(
    getEvent(type, 1),
    {
      workspaceId,
      subject,
      actor: context.actor,
      correlationId: context.correlationId,
      causationId: null,
      payload,
    },
    { newId: context.newId, now: context.now },
  );
}

const refOf = (angle: AngleRef) => ({
  contactId: angle.contactId,
  companyId: angle.companyId,
  personaId: angle.personaId,
  personaVersion: angle.personaVersion,
  runId: angle.runId,
});

export function angleApproved(
  context: ReviewEventContext,
  workspaceId: Id<"ws">,
  angle: AngleRef,
  approval: {
    readonly edited: boolean;
    readonly sequenceId: string;
    readonly enrollmentId: string;
  },
): EventInput {
  return eventOf(context, workspaceId, "angle.approved", `contact:${angle.contactId}`, {
    ...refOf(angle),
    edited: approval.edited,
    sequenceId: approval.sequenceId,
    enrollmentId: approval.enrollmentId,
  });
}

export function angleRejected(
  context: ReviewEventContext,
  workspaceId: Id<"ws">,
  angle: AngleRef,
  reason: RejectReason,
): EventInput {
  return eventOf(context, workspaceId, "angle.rejected", `contact:${angle.contactId}`, {
    ...refOf(angle),
    reason,
  });
}

export function angleApprovalUndone(
  context: ReviewEventContext,
  workspaceId: Id<"ws">,
  angle: AngleRef,
  enrollmentId: string,
): EventInput {
  return eventOf(context, workspaceId, "angle.approval_undone", `contact:${angle.contactId}`, {
    ...refOf(angle),
    enrollmentId,
  });
}

export function angleRejectionUndone(
  context: ReviewEventContext,
  workspaceId: Id<"ws">,
  angle: AngleRef,
  reason: RejectReason,
): EventInput {
  return eventOf(context, workspaceId, "angle.rejection_undone", `contact:${angle.contactId}`, {
    ...refOf(angle),
    reason,
  });
}

export function calibrationMarked(
  context: ReviewEventContext,
  workspaceId: Id<"ws">,
  mark: {
    readonly companyId: string;
    readonly personaId: string;
    readonly personaVersion: number;
    readonly mark: CalibrationMark;
  },
): EventInput {
  return eventOf(context, workspaceId, "calibration.marked", `company:${mark.companyId}`, {
    companyId: mark.companyId,
    personaId: mark.personaId,
    personaVersion: mark.personaVersion,
    mark: mark.mark,
  });
}
