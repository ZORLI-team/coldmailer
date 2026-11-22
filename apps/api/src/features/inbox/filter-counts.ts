/**
 * Filter counts (AC-F028-2): read from `thread_counters`, which the inbox's
 * handlers keep, summed over the mailboxes in view. Counts are what admins
 * may see of members' private mailboxes, so those count here too.
 */
import type { Id } from "@ce/core/ids";
import { inJsonList, threadCounters, type Database } from "@ce/db";
import { INBOX_FILTERS, type InboxFilter } from "./counters.ts";

export type FilterCounts = Record<InboxFilter, number>;

export async function filterCounts(
  db: Database,
  workspaceId: Id<"ws">,
  mailboxIds: readonly string[],
): Promise<FilterCounts> {
  const counts = Object.fromEntries(INBOX_FILTERS.map((filter) => [filter, 0])) as FilterCounts;
  if (mailboxIds.length === 0) return counts;
  // At most one row per mailbox and filter.
  const rows = await db.forWorkspace(workspaceId).select(threadCounters, {
    where: inJsonList(threadCounters.mailboxId, mailboxIds),
  });
  for (const row of rows)
    if (row.counter in counts) counts[row.counter as InboxFilter] += Math.max(row.count, 0);
  return counts;
}
