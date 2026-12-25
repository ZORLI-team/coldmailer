/**
 * The mailboxes a member may see in the inbox, by the ownership rules
 * (F-013, `visibleResources`): their own and the shared ones; for an admin
 * also members' private mailboxes, whose content they see only when the
 * workspace allows (each read audited) and otherwise only counts. The list
 * is cached in KV for VISIBLE_MAILBOX_CACHE_SECONDS (docs/REFERENCE.md,
 * Unified inbox query), so a role change applies within that time. The key
 * carries the workspace's mailbox version (how many mailboxes it has and
 * when one last changed scope), so a newly connected, shared or removed
 * mailbox shows at once (CR-123 FLOW-9).
 */
import { VISIBLE_MAILBOX_CACHE_SECONDS } from "@ce/core/constants";
import { parseWith } from "@ce/core/validation";
import { countAll, eq, maxOf, resourceScopes, type Database } from "@ce/db";
import { z } from "zod";
import {
  RESOURCES,
  type ResourcePage,
  visibleResources,
  type Viewer,
} from "../../platform/ownership/index.ts";
import { listRead } from "../../http/lists/index.ts";
import { RESOURCES_PAGE_SIZE } from "@ce/core/constants";

const visibleMailboxSchema = z.strictObject({
  id: z.string(),
  access: z.enum(["full", "metadata", "audited"]),
  ownerId: z.string().nullable(),
  scope: z.enum(["personal", "shared", "instance"]),
});
export type VisibleMailbox = z.infer<typeof visibleMailboxSchema>;

/** My inbox (owned mailboxes), Team (shared mailboxes) or All (docs/REFERENCE.md, Visibility). */
export const INBOX_VIEWS = Object.freeze(["mine", "team", "all"] as const);
export type InboxView = (typeof INBOX_VIEWS)[number];

export type MailboxCache = Pick<KVNamespace, "get" | "put">;

function cacheKey(viewer: Viewer, version: string): string {
  const standing = `${viewer.isAdmin ? "admin" : "member"}:${viewer.adminsReadPrivateContent ? "audited" : "plain"}`;
  return `inbox:visible-mailboxes:${viewer.workspaceId}:${viewer.userId}:${standing}:${version}`;
}

/** The workspace's mailbox version: its mailbox count and latest scope change, one indexed read. */
export async function mailboxVersion(db: Database, workspaceId: string): Promise<string> {
  const [row] = await db.forWorkspace(workspaceId).aggregate(
    resourceScopes,
    { count: countAll, latest: maxOf(resourceScopes.updatedAt) },
    {
      where: eq(resourceScopes.resourceType, "mailbox"),
      groupBy: [resourceScopes.resourceType],
    },
  );
  return row === undefined ? "0" : `${String(row.count)}-${String(row.latest ?? 0)}`;
}

async function readAll(db: Database, viewer: Viewer): Promise<VisibleMailbox[]> {
  const found: VisibleMailbox[] = [];
  let cursor: string | undefined;
  do {
    const page: ResourcePage = await visibleResources(db, viewer, {
      type: "mailbox",
      read: listRead(RESOURCES, { limit: RESOURCES_PAGE_SIZE, cursor }),
    });
    found.push(
      ...page.items.map((item) => ({
        id: item.resourceId,
        access: item.access,
        ownerId: item.ownerId,
        scope: item.scope,
      })),
    );
    cursor = page.nextCursor ?? undefined;
  } while (cursor !== undefined);
  return found;
}

/** Every mailbox `viewer` may see, with what they may see of each. */
export async function visibleMailboxes(
  db: Database,
  cache: MailboxCache,
  viewer: Viewer,
): Promise<VisibleMailbox[]> {
  const key = cacheKey(viewer, await mailboxVersion(db, viewer.workspaceId));
  const cached = await cache.get(key, "json");
  if (cached !== null)
    return parseWith(z.array(visibleMailboxSchema), cached, { source: "visible mailboxes cache" });
  const found = await readAll(db, viewer);
  // Best effort: the inbox's requests arrive together (list, counts, thread, live ticket) and
  // all miss when the entry expires; KV refuses a second write to a key within a second (429),
  // and a missed write only means the next request reads D1 again.
  await cache
    .put(key, JSON.stringify(found), { expirationTtl: VISIBLE_MAILBOX_CACHE_SECONDS })
    .catch(() => undefined);
  return found;
}

/** The mailboxes of a view, narrowed to one mailbox when asked. */
export function inView(
  mailboxes: readonly VisibleMailbox[],
  viewer: Viewer,
  choice: { view: InboxView; mailboxId: string | null },
): VisibleMailbox[] {
  return mailboxes.filter(
    (mailbox) =>
      (choice.mailboxId === null || mailbox.id === choice.mailboxId) &&
      (choice.view === "all" ||
        (choice.view === "mine" ? mailbox.ownerId === viewer.userId : mailbox.scope === "shared")),
  );
}

/** The mailboxes whose threads `viewer` may read: everything but metadata-only ones. */
export function readable(mailboxes: readonly VisibleMailbox[]): VisibleMailbox[] {
  return mailboxes.filter((mailbox) => mailbox.access !== "metadata");
}
