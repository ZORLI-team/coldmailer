/**
 * The cooldown after a sequence (T-080, CR-078): a contact whose enrolment
 * finished (completed, or stopped for any reason but a Workflow that never
 * started) less than COOLDOWN_AFTER_SEQUENCE_DAYS ago cannot join another
 * campaign. The campaigns' enrolment guard asks before it claims a
 * company; the refusal names the day the contact may join, in its message
 * (which the screens show) and as `details.mayJoinAt`. A contact is known
 * by the enrolment's address (trimmed, lower case), which the
 * `enrollments_workspace_address` index serves.
 */
import { COOLDOWN_AFTER_SEQUENCE_DAYS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import {
  and,
  desc,
  enrollments,
  eq,
  gt,
  inArray,
  isNull,
  ne,
  or,
  type ScopedRepository,
} from "@ce/db";
import { CAMPAIGN_ERRORS } from "../errors.ts";

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const COOLDOWN_MS = COOLDOWN_AFTER_SEQUENCE_DAYS * MS_PER_DAY;

/** The enrolment that holds the address back, and when it may join another campaign. */
export interface Cooldown {
  readonly enrollmentId: string;
  readonly mayJoinAt: number;
}

/**
 * The most recent enrolment of `address` that finished in another sequence
 * than `sequenceId` within the cooldown, or null when the address may join.
 */
export async function cooldownOf(
  workspace: ScopedRepository,
  address: string,
  sequenceId: string,
  now: number,
): Promise<Cooldown | null> {
  const [finished] = await workspace.select(enrollments, {
    where: and(
      eq(enrollments.address, address),
      ne(enrollments.sequenceId, sequenceId),
      inArray(enrollments.status, ["completed", "stopped"]),
      gt(enrollments.endedAt, now - COOLDOWN_MS),
      or(isNull(enrollments.stopReason), ne(enrollments.stopReason, "not_started")),
    ),
    orderBy: [desc(enrollments.endedAt)],
    limit: 1,
  });
  if (finished?.endedAt == null) return null;
  return { enrollmentId: finished.id, mayJoinAt: finished.endedAt + COOLDOWN_MS };
}

/** The calendar day (UTC) of a time, as 2027-02-17. */
function dayOf(time: number): string {
  return new Date(time).toISOString().slice(0, "yyyy-mm-dd".length);
}

/** Refuses the enrolment while the address cools down. */
export async function assertNotCoolingDown(
  workspace: ScopedRepository,
  address: string,
  sequenceId: string,
  now: number,
): Promise<void> {
  const cooldown = await cooldownOf(workspace, address, sequenceId, now);
  if (cooldown === null) return;
  throw new AppError(CAMPAIGN_ERRORS.coolingDown, {
    message: `This contact finished a sequence less than ${String(COOLDOWN_AFTER_SEQUENCE_DAYS)} days ago, so they may join another campaign from ${dayOf(cooldown.mayJoinAt)}.`,
    details: { mayJoinAt: cooldown.mayJoinAt, enrollmentId: cooldown.enrollmentId },
  });
}
