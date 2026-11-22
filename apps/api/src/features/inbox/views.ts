/**
 * Saved views (F-028): a member's named inbox filters, theirs alone. Saving
 * a name again replaces its filters.
 */
import { INBOX_PAGE_SIZE } from "@ce/core/constants";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { and, asc, eq, savedViews, type Database, type Row, type SavedViewFilters } from "@ce/db";

export type SavedViewRow = Row<typeof savedViews>;

interface Owner {
  readonly workspaceId: Id<"ws">;
  readonly userId: string;
}

const mine = (owner: Owner, name?: string) =>
  and(
    eq(savedViews.userId, owner.userId),
    name === undefined ? undefined : eq(savedViews.name, name),
  );

/** The member's views by name, at most INBOX_PAGE_SIZE. */
export async function listViews(db: Database, owner: Owner): Promise<SavedViewRow[]> {
  return await db.forWorkspace(owner.workspaceId).select(savedViews, {
    where: mine(owner),
    orderBy: [asc(savedViews.name)],
    limit: INBOX_PAGE_SIZE,
  });
}

export async function saveView(
  db: Database,
  owner: Owner,
  view: { name: string; filters: SavedViewFilters },
): Promise<SavedViewRow> {
  const repository = db.forWorkspace(owner.workspaceId);
  const [, saved] = await db.batch([
    repository.insert(savedViews, { userId: owner.userId, ...view }, { ignoreConflicts: true }),
    repository.update(savedViews, { filters: view.filters }, mine(owner, view.name)),
  ]);
  const [row] = saved;
  // Removed by another request between the two statements.
  if (row === undefined) throw new AppError(CORE_ERRORS.conflict, { details: { name: view.name } });
  return row;
}

/** Removes the member's view; answers whether there was one. */
export async function removeView(db: Database, owner: Owner, name: string): Promise<boolean> {
  const removed = await db.forWorkspace(owner.workspaceId).delete(savedViews, mine(owner, name));
  return removed.length > 0;
}
