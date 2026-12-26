/** An email in Review that an agent was asked to write again: still at it, or would not (CR-185, CR-222). */
import { skipIn, UNFINISHED_TASK_STATUSES } from "@ce/core/tasks";
import { and, desc, eq, gt, inArray, tasks, type ScopedRepository } from "@ce/db";
import type { AngleRow } from "../angles/index.ts";

/** Whether an agent is writing this email again: a person sent it back (CR-185). */
export async function beingRewritten(
  workspace: ScopedRepository,
  { contactId, runId }: Pick<AngleRow, "contactId" | "runId">,
): Promise<boolean> {
  const [task] = await workspace.select(tasks, {
    where: and(
      eq(tasks.contactId, contactId),
      eq(tasks.runId, runId),
      inArray(tasks.status, [...UNFINISHED_TASK_STATUSES]),
    ),
    limit: 1,
  });
  return task !== undefined;
}

/** Why an agent asked to write this email again would not (CR-222); null when none refused. */
export async function skippedSince(
  workspace: ScopedRepository,
  { contactId, runId, writtenAt }: Pick<AngleRow, "contactId" | "runId" | "writtenAt">,
): Promise<string | null> {
  const [last] = await workspace.select(tasks, {
    where: and(
      eq(tasks.contactId, contactId),
      eq(tasks.runId, runId),
      eq(tasks.status, "done"),
      gt(tasks.finishedAt, writtenAt),
    ),
    orderBy: [desc(tasks.finishedAt)],
    limit: 1,
  });
  return last === undefined ? null : skipIn(last.answers);
}
