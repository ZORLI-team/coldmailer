/** One change on many enrolments: every running or waiting one that matches, page by page. */
import { SEQUENCES_PAGE_SIZE } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import { and, asc, enrollments, gt, inArray, type SelectOptions } from "@ce/db";
import type { EventRuntime } from "../../events/runtime.ts";
import { LIVE_STATUSES, type EnrollmentRow } from "./store.ts";

type SQL = NonNullable<SelectOptions["where"]>;

/**
 * Runs `change` on every running or waiting enrolment of the workspace that
 * matches `where`, a page of SEQUENCES_PAGE_SIZE at a time; answers the ids
 * it changed. Each change commits on its own, so a retry redoes only the rest.
 */
export async function changeEach(
  runtime: EventRuntime,
  workspaceId: Id<"ws">,
  where: SQL | undefined,
  change: (row: EnrollmentRow) => Promise<EnrollmentRow | null>,
): Promise<Id<"enr">[]> {
  const changed: Id<"enr">[] = [];
  let after: string | null = null;
  for (;;) {
    const page: EnrollmentRow[] = await runtime.db.forWorkspace(workspaceId).select(enrollments, {
      where: and(
        where,
        inArray(enrollments.status, LIVE_STATUSES),
        after === null ? undefined : gt(enrollments.id, after),
      ),
      orderBy: [asc(enrollments.id)],
      limit: SEQUENCES_PAGE_SIZE,
    });
    for (const row of page) if ((await change(row)) !== null) changed.push(row.id as Id<"enr">);
    const last = page.at(-1);
    if (last === undefined || page.length < SEQUENCES_PAGE_SIZE) return changed;
    after = last.id;
  }
}
