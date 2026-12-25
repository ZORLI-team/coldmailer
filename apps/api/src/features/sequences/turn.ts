/**
 * When a sequence's next step is due, and its turn at the mailbox (CR-201):
 * follow-ups go first, then whoever has waited longest. The engine asks for
 * a slot with it, and the list of waiting emails (`send-queue`, CR-202) works
 * out the same turns.
 */
import { SEQUENCE_STEP_DELAY_MAX_DAYS } from "@ce/core/constants";
import { MS_PER_DAY } from "@ce/core/time";
import type { Turn } from "../../objects/mailbox-coordinator/index.ts";
import type { EnrollmentRow, StepRow } from "./store.ts";
import type { SendWindow } from "./window.ts";

/** How long after the step before it a step is due, in ms. */
export function delayOf(step: Pick<StepRow, "delayDays">): number {
  return Math.min(step.delayDays, SEQUENCE_STEP_DELAY_MAX_DAYS) * MS_PER_DAY;
}

/** When the next step is due: its delay after the step before (or after the enrolment). */
export function dueAt(row: EnrollmentRow, step: StepRow): number {
  return (row.lastSentAt ?? row.createdAt) + delayOf(step);
}

/** `window` is null for a test mailbox, which skips it. */
export function turnOf(row: EnrollmentRow, step: StepRow, window: SendWindow | null): Turn {
  const followUp = row.stepsSent > 0;
  return {
    followUp,
    since: followUp ? dueAt(row, step) : row.createdAt,
    timeZone: row.timeZone,
    window,
  };
}
