/** Placement tests' rows (CR-252), and when each unfinished one is next looked at. */
import { PLACEMENT_TESTS_KEPT } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import {
  asc,
  desc,
  eq,
  lte,
  placementChecks,
  placementTests,
  type Database,
  type Row,
} from "@ce/db";

export type PlacementTestRow = Row<typeof placementTests>;
export type PlacementCheckRow = Row<typeof placementChecks>;

/** The mailbox's tests, newest first. */
export async function latestTests(
  db: Database,
  workspaceId: Id<"ws">,
  mailboxId: Id<"mbx">,
): Promise<PlacementTestRow[]> {
  return await db.forWorkspace(workspaceId).select(placementTests, {
    where: eq(placementTests.mailboxId, mailboxId),
    orderBy: [desc(placementTests.sentAt), desc(placementTests.id)],
    limit: PLACEMENT_TESTS_KEPT,
  });
}

export async function findTest(
  db: Database,
  workspaceId: Id<"ws">,
  id: string,
): Promise<PlacementTestRow | null> {
  const [row] = await db
    .forWorkspace(workspaceId)
    .select(placementTests, { where: eq(placementTests.id, id), limit: 1 });
  return row ?? null;
}

export function scheduleCheck(
  db: Database,
  testWorkspaceId: Id<"ws">,
  testId: string,
  dueAt: number,
) {
  return db.forInstance().insert(placementChecks, { testId, testWorkspaceId, dueAt });
}

export function endChecks(db: Database, testId: string) {
  return db.forInstance().delete(placementChecks, eq(placementChecks.testId, testId));
}

export async function dueChecks(
  db: Database,
  now: number,
  limit: number,
): Promise<PlacementCheckRow[]> {
  return await db.forInstance().select(placementChecks, {
    where: lte(placementChecks.dueAt, now),
    orderBy: [asc(placementChecks.dueAt)],
    limit,
  });
}
