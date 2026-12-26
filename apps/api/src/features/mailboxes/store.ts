/**
 * The mailboxes tables' reads, always through the scoped repository: a
 * workspace's mailboxes with `forWorkspace`, the instance's links to its
 * provider apps with `forInstance`.
 */
import { MAILBOXES_MAX } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import {
  and,
  asc,
  eq,
  isNull,
  mailboxAppLinks,
  mailboxCredentials,
  mailboxes,
  type Database,
  type Row,
} from "@ce/db";

export type MailboxRow = Row<typeof mailboxes>;
export type CredentialRow = Row<typeof mailboxCredentials>;

const connected = isNull(mailboxes.removedAt);

/** The query for the workspace's connected mailbox with this address, to batch with others. */
export function byAddressQuery(db: Database, workspaceId: Id<"ws">, address: string) {
  return db.forWorkspace(workspaceId).select(mailboxes, {
    where: and(eq(mailboxes.address, address), connected),
    limit: 1,
  });
}

/** The workspace's connected mailbox with this address, or null. */
export async function findByAddress(
  db: Database,
  workspaceId: Id<"ws">,
  address: string,
): Promise<MailboxRow | null> {
  const [row] = await byAddressQuery(db, workspaceId, address);
  return row ?? null;
}

/** The workspace's connected mailbox with this id, or null. */
export async function findMailbox(
  db: Database,
  workspaceId: Id<"ws">,
  id: Id<"mbx">,
): Promise<MailboxRow | null> {
  const [row] = await db.forWorkspace(workspaceId).select(mailboxes, {
    where: and(eq(mailboxes.id, id), connected),
    limit: 1,
  });
  return row ?? null;
}

export async function findCredential(
  db: Database,
  workspaceId: Id<"ws">,
  id: Id<"mbx">,
): Promise<CredentialRow | null> {
  const [row] = await db.forWorkspace(workspaceId).select(mailboxCredentials, {
    where: eq(mailboxCredentials.mailboxId, id),
    limit: 1,
  });
  return row ?? null;
}

/** The workspace's connected mailboxes by address, at most MAILBOXES_MAX. */
export async function listConnected(db: Database, workspaceId: Id<"ws">): Promise<MailboxRow[]> {
  return await db.forWorkspace(workspaceId).select(mailboxes, {
    where: connected,
    orderBy: [asc(mailboxes.address)],
    limit: MAILBOXES_MAX,
  });
}

/**
 * The mailboxes connected through a provider app: in `workspaceId`, or (null)
 * in every workspace through an instance app, counted up to MAILBOXES_MAX.
 */
export async function countByApp(
  db: Database,
  providerAppId: Id<"app">,
  workspaceId: Id<"ws"> | null,
): Promise<number> {
  const rows =
    workspaceId === null
      ? await db.forInstance().select(mailboxAppLinks, {
          where: eq(mailboxAppLinks.providerAppId, providerAppId),
          limit: MAILBOXES_MAX,
        })
      : await db.forWorkspace(workspaceId).select(mailboxes, {
          where: and(eq(mailboxes.providerAppId, providerAppId), connected),
          limit: MAILBOXES_MAX,
        });
  return rows.length;
}
