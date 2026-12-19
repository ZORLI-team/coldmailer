/**
 * What an admin knows a waiting item by (CR-139): a mailbox's address, a
 * persona's, offer's or provider app's name. The transfer screen lists the
 * items of members who left, who are no longer members to name, so these
 * labels are what tells their items apart.
 */
import type { Id } from "@ce/core/ids";
import { inJsonList, mailboxes, offers, personas, providerApps, type Database } from "@ce/db";
import type { ResourceRow } from "./store.ts";

function idsOf(items: readonly ResourceRow[], type: string): string[] {
  return items.filter((item) => item.resourceType === type).map((item) => item.resourceId);
}

/** Each item's label by its id; an item whose row is gone has none. */
export async function labelsOf(
  db: Database,
  workspaceId: Id<"ws">,
  items: readonly ResourceRow[],
): Promise<Map<string, string>> {
  const scoped = db.forWorkspace(workspaceId);
  const [boxes, kept, sold, apps] = await db.batch([
    scoped.select(mailboxes, { where: inJsonList(mailboxes.id, idsOf(items, "mailbox")) }),
    scoped.select(personas, { where: inJsonList(personas.id, idsOf(items, "persona")) }),
    scoped.select(offers, { where: inJsonList(offers.id, idsOf(items, "offer")) }),
    scoped.select(providerApps, {
      where: inJsonList(providerApps.id, idsOf(items, "provider_app")),
    }),
  ]);
  const labels = new Map<string, string>();
  for (const box of boxes) labels.set(box.id, box.address);
  for (const row of [...kept, ...sold, ...apps]) labels.set(row.id, row.name);
  return labels;
}
