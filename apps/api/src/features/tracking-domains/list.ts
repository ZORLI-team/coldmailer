/**
 * The workspace's tracking domains as the screen shows them, with whether
 * the instance has Cloudflare for SaaS set up and the CNAME target to point
 * hostnames at. The token and the zone are never shown to a workspace.
 */
import { TRACKING_DOMAINS_MAX } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import { saasConnection } from "./cloudflare/setup.ts";
import type { TrackingContext } from "./context.ts";
import { listTrackingDomains, type TrackingDomainRow } from "./store.ts";
import { viewOf, type TrackingDomainView } from "./view.ts";

export interface TrackingDomainList {
  items: TrackingDomainView[];
  max: number;
  setup: { configured: boolean; cnameTarget: string | null };
}

export async function listForWorkspace(
  context: TrackingContext,
  workspaceId: Id<"ws">,
): Promise<TrackingDomainList> {
  const [rows, connection] = await Promise.all([
    listTrackingDomains(context.runtime.db, workspaceId),
    saasConnection(context),
  ]);
  const { configured, cnameTarget } = connection;
  return {
    items: rows.map((row) => viewOf(row, cnameTarget)),
    max: TRACKING_DOMAINS_MAX,
    setup: { configured, cnameTarget },
  };
}

/** One domain as the list shows it. */
export async function viewOne(
  context: TrackingContext,
  row: TrackingDomainRow,
): Promise<TrackingDomainView> {
  return viewOf(row, (await saasConnection(context)).cnameTarget);
}
