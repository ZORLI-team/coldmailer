/**
 * Which tracking domain new emails use (AC-F045-3): the workspace's first
 * active one, by hostname, or null. A pending or paused domain is never
 * used, so a broken CNAME or certificate pauses tracking for new emails
 * until a check finds it active again. Link and open tracking (T-058) and
 * unsubscribe links (T-060) ask this when they build an email.
 */
import type { Id } from "@ce/core/ids";
import type { Database } from "@ce/db";
import { activeHostname } from "./store.ts";

export async function trackingHostFor(db: Database, workspaceId: Id<"ws">): Promise<string | null> {
  return activeHostname(db, workspaceId);
}
