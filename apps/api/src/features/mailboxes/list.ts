/**
 * The mailboxes a member sees on the connect screen: their own, private or
 * shared, and the ones others shared with the workspace (AC-F013-1; an
 * admin's view of others' private mailboxes is the Mailboxes screen's,
 * T-040). Each comes with its status: waiting for a new owner or for its
 * owner to reconnect it (ownership, CR-028), else its coordinator's health.
 */
import { MAILBOXES_MAX } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import { eq, resourceScopes } from "@ce/db";
import { coordinatorFor } from "../../objects/mailbox-coordinator/client.ts";
import type { MailboxHealth } from "../../objects/mailbox-coordinator/state.ts";
import { accessTo, type ResourceRow } from "../../platform/ownership/index.ts";
import type { MailboxesContext } from "./context.ts";
import { MAILBOX_RESOURCE, type MailboxProvider, type Visibility } from "./model.ts";
import { listConnected, type MailboxRow } from "./store.ts";

export const MAILBOX_STATUSES = Object.freeze([
  "connected",
  "degraded",
  "reconnect_needed",
  "awaiting_transfer",
  "stopped",
] as const);
export type MailboxStatus = (typeof MAILBOX_STATUSES)[number];

export interface MailboxView {
  id: Id<"mbx">;
  address: string;
  displayName: string | null;
  provider: MailboxProvider;
  providerAppId: Id<"app"> | null;
  visibility: Visibility;
  /** The viewer connected it (and may remove or reconnect it). */
  mine: boolean;
  status: MailboxStatus;
  connectedAt: number;
}

/** What listing reads with: the database, and the coordinators for a health not kept yet. */
type ListContext = Pick<MailboxesContext, "runtime" | "coordinators">;

function statusOf(owner: ResourceRow, health: MailboxHealth | null): MailboxStatus {
  if (owner.state === "awaiting_transfer") return "awaiting_transfer";
  if (owner.state === "awaiting_reconnection") return "reconnect_needed";
  if (health === null || health === "healthy") return "connected";
  return health;
}

async function healthOf(context: ListContext, row: MailboxRow): Promise<MailboxHealth | null> {
  if (row.provider === "smtp") return null;
  // Kept on the row since CR-123 (PERF-6); only a mailbox never changed wakes its coordinator.
  if (row.health !== null) return row.health;
  const status = await coordinatorFor(context.coordinators, row.id as Id<"mbx">).status();
  return status?.health ?? null;
}

export async function listVisible(
  context: ListContext,
  viewer: { workspaceId: Id<"ws">; userId: string },
): Promise<MailboxView[]> {
  const { db } = context.runtime;
  const [rows, owners] = await Promise.all([
    listConnected(db, viewer.workspaceId),
    db.forWorkspace(viewer.workspaceId).select(resourceScopes, {
      where: eq(resourceScopes.resourceType, MAILBOX_RESOURCE),
      limit: MAILBOXES_MAX,
    }),
  ]);
  const ownerOf = new Map(owners.map((owner) => [owner.resourceId, owner]));
  const who = { ...viewer, isAdmin: false, adminsReadPrivateContent: false };
  const visible = rows.flatMap((row) => {
    const owner = ownerOf.get(row.id);
    return owner !== undefined && accessTo(owner, who) === "full" ? [{ row, owner }] : [];
  });
  return Promise.all(
    visible.map(async ({ row, owner }) => ({
      id: row.id as Id<"mbx">,
      address: row.address,
      displayName: row.displayName,
      provider: row.provider,
      providerAppId: row.providerAppId as Id<"app"> | null,
      visibility: owner.scope === "shared" ? "shared" : "personal",
      mine: owner.ownerId === viewer.userId,
      status: statusOf(owner, await healthOf(context, row)),
      connectedAt: row.connectedAt,
    })),
  );
}
