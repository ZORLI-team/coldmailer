/** How sequences and enrolments are answered (F-032). */
import { SEQUENCES_PAGE_SIZE } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import type { z } from "@hono/zod-openapi";
import type { EventRuntime } from "../../../events/runtime.ts";
import { stuckByKeys } from "../../send/stuck.ts";
import type { SequenceDefinition } from "../definitions.ts";
import { PAUSE_REASONS, STOP_REASONS, type PauseReason, type StopReason } from "../events.ts";
import { nextDueOf } from "../next-due.ts";
import type { EnrollmentRow, SequenceRow } from "../store.ts";
import type { enrollmentSchema, sequenceSchema, sequenceSummarySchema } from "./schemas.ts";

export function sequenceView({
  sequence,
  steps,
}: SequenceDefinition): z.infer<typeof sequenceSchema> {
  return {
    id: sequence.id,
    name: sequence.name,
    version: sequence.version,
    stepsVersion: steps[0]?.version ?? sequence.version,
    steps: steps.map((step) => ({
      position: step.position,
      delayDays: step.delayDays,
      subject: step.subject,
      body: step.body,
    })),
    createdAt: sequence.createdAt,
    updatedAt: sequence.updatedAt,
    ...(sequence.archivedAt === null ? {} : { archivedAt: sequence.archivedAt }),
  };
}

export function sequenceSummary(row: SequenceRow): z.infer<typeof sequenceSummarySchema> {
  return {
    id: row.id,
    name: row.name,
    version: row.version,
    updatedAt: row.updatedAt,
    ...(row.archivedAt === null ? {} : { archivedAt: row.archivedAt }),
  };
}

const isStopReason = (value: string | null): value is StopReason =>
  (STOP_REASONS as readonly (string | null)[]).includes(value);
const isPauseReason = (value: string | null): value is PauseReason =>
  (PAUSE_REASONS as readonly (string | null)[]).includes(value);

export function enrollmentView(
  row: EnrollmentRow,
  needsALook = false,
  nextAt: number | null = null,
): z.infer<typeof enrollmentSchema> {
  return {
    id: row.id,
    sequenceId: row.sequenceId,
    sequenceVersion: row.sequenceVersion,
    mailboxId: row.mailboxId,
    email: row.address,
    name: row.name,
    timeZone: row.timeZone,
    status: row.status,
    pauseReason: isPauseReason(row.pauseReason) ? row.pauseReason : null,
    resumeAt: row.resumeAt,
    stopReason: isStopReason(row.stopReason) ? row.stopReason : null,
    stepsSent: row.stepsSent,
    lastSentAt: row.lastSentAt,
    createdAt: row.createdAt,
    endedAt: row.endedAt,
    needsALook,
    nextAt,
  };
}

/** The key of the step an enrolment sends next (or was sending when it stopped). */
const nextStepKey = (row: EnrollmentRow) => `${row.id}:${String(row.stepsSent + 1)}`;

/**
 * The view of these enrolments, each with when its next email is due, and marked Needs a look when the message
 * of its next step has been stuck in `sending` longer than SEND_STUCK_MINUTES.
 */
export async function enrollmentsWithLook(
  runtime: EventRuntime,
  workspaceId: Id<"ws">,
  rows: readonly EnrollmentRow[],
): Promise<(row: EnrollmentRow) => z.infer<typeof enrollmentSchema>> {
  const [stuck, dueOf] = await Promise.all([
    stuckByKeys(runtime.db, workspaceId, rows.map(nextStepKey), runtime.now()),
    nextDueOf(runtime.db, workspaceId, rows),
  ]);
  const keys = new Set(stuck.map((message) => message.idempotencyKey));
  return (row) => enrollmentView(row, keys.has(nextStepKey(row)), dueOf(row));
}

/** A page and the cursor of the next one (null on the last page). */
export function pageOf<Row extends { id: string }, View>(
  rows: readonly Row[],
  view: (row: Row) => View,
) {
  const last = rows.at(-1);
  return {
    items: rows.map(view),
    next: rows.length === SEQUENCES_PAGE_SIZE && last !== undefined ? last.id : null,
  };
}
