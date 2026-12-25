/** When each enrolment's next email is due, or its out-of-office pause ends (CR-204); it leaves then or later. */
import type { Id } from "@ce/core/ids";
import type { Database } from "@ce/db";
import { stepsOf, type EnrollmentRow, type StepRow } from "./store.ts";
import { dueAt } from "./turn.ts";

const versionOf = (row: EnrollmentRow) => `${row.sequenceId}:${String(row.sequenceVersion)}`;

export async function nextDueOf(
  db: Database,
  workspaceId: Id<"ws">,
  rows: readonly EnrollmentRow[],
): Promise<(row: EnrollmentRow) => number | null> {
  const running = new Map(
    rows.filter(({ status }) => status === "active").map((row) => [versionOf(row), row]),
  );
  const steps = new Map<string, StepRow[]>(
    await Promise.all(
      [...running].map(
        async ([version, { sequenceId, sequenceVersion }]) =>
          [version, await stepsOf(db, workspaceId, sequenceId, sequenceVersion)] as const,
      ),
    ),
  );
  return (row) => {
    if (row.status === "paused") return row.resumeAt;
    if (row.status !== "active") return null;
    const step = steps.get(versionOf(row))?.[row.stepsSent];
    return step === undefined ? null : dueAt(row, step);
  };
}
