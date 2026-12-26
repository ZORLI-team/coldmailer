/**
 * The cooldown after a sequence (T-080, CR-078): a contact whose enrolment
 * finished (completed, or stopped for any reason but a Workflow that never
 * started) less than COOLDOWN_AFTER_SEQUENCE_DAYS ago cannot join another
 * campaign, nor the same one again (CR-167). An enrolment in the same
 * campaign that ended before any email went out holds no one back, so a
 * person stopped by mistake can be enrolled again. The campaigns' enrolment guard asks before it claims a
 * company; the refusal names the day the contact may join, in its message
 * (which the screens show) and as `details.mayJoinAt`. A contact is known
 * by the enrolment's address (trimmed, lower case), which the
 * `enrollments_workspace_address` index serves.
 */
import { COOLDOWN_AFTER_SEQUENCE_DAYS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { MS_PER_DAY } from "@ce/core/time";
import {
  and,
  desc,
  enrollments,
  eq,
  gt,
  inArray,
  isNull,
  messages,
  ne,
  or,
  type ScopedRepository,
} from "@ce/db";
import { CAMPAIGN_ERRORS } from "../errors.ts";

const COOLDOWN_MS = COOLDOWN_AFTER_SEQUENCE_DAYS * MS_PER_DAY;
/** The latest enrolments looked at for a first email that was never counted. */
const UNSENT_ENROLMENTS_READ = 20;

/** The enrolment that holds the address back, and when it may join a campaign. */
export interface Cooldown {
  readonly enrollmentId: string;
  readonly mayJoinAt: number;
}

/** The first of these enrolments whose first email went out, or may have, without being counted. */
async function firstEmailed<Row extends { id: string }>(
  workspace: ScopedRepository,
  rows: readonly Row[],
): Promise<Row | undefined> {
  if (rows.length === 0) return undefined;
  const keyOf = (row: Row) => `${row.id}:1`;
  const mailed = await workspace.select(messages, {
    where: and(
      inArray(messages.idempotencyKey, rows.map(keyOf)),
      inArray(messages.status, ["sending", "sent"]),
    ),
  });
  const keys = new Set(mailed.map((message) => message.idempotencyKey));
  return rows.find((row) => keys.has(keyOf(row)));
}

/**
 * The most recent enrolment of `address` that finished within the cooldown,
 * or null when the address may join `sequenceId`. One in that same sequence
 * counts only when it emailed them.
 */
export async function cooldownOf(
  workspace: ScopedRepository,
  address: string,
  sequenceId: string,
  now: number,
): Promise<Cooldown | null> {
  const recent = and(
    eq(enrollments.address, address),
    inArray(enrollments.status, ["completed", "stopped"]),
    gt(enrollments.endedAt, now - COOLDOWN_MS),
    or(isNull(enrollments.stopReason), ne(enrollments.stopReason, "not_started")),
  );
  const [counted] = await workspace.select(enrollments, {
    where: and(recent, or(ne(enrollments.sequenceId, sequenceId), gt(enrollments.stepsSent, 0))),
    orderBy: [desc(enrollments.endedAt)],
    limit: 1,
  });
  const finished =
    counted ??
    (await firstEmailed(
      workspace,
      await workspace.select(enrollments, {
        where: and(recent, eq(enrollments.sequenceId, sequenceId)),
        orderBy: [desc(enrollments.endedAt)],
        limit: UNSENT_ENROLMENTS_READ,
      }),
    ));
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
    message: `This contact finished a sequence less than ${String(COOLDOWN_AFTER_SEQUENCE_DAYS)} days ago, so they may join a campaign from ${dayOf(cooldown.mayJoinAt)}.`,
    details: { mayJoinAt: cooldown.mayJoinAt, enrollmentId: cooldown.enrollmentId },
  });
}
