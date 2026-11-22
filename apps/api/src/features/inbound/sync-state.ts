/**
 * Where a mailbox's reading stands (`mailbox_syncs`): the adapter's cursor,
 * kept after every read so a run that stops part way resumes from the last
 * batch it stored, and Gmail's watch times. Only the mailbox's coordinator
 * writes it, one sync at a time.
 */
import type { Id } from "@ce/core/ids";
import { eq, mailboxSyncs, type Database, type Row } from "@ce/db";

export type SyncState = Row<typeof mailboxSyncs>;

export async function syncStateOf(
  db: Database,
  workspaceId: Id<"ws">,
  mailboxId: Id<"mbx">,
): Promise<SyncState | null> {
  const [row] = await db.forWorkspace(workspaceId).select(mailboxSyncs, {
    where: eq(mailboxSyncs.mailboxId, mailboxId),
    limit: 1,
  });
  return row ?? null;
}

/** The first position: the mailbox as it is at connect, so no history is read. */
export async function startSyncState(
  db: Database,
  workspaceId: Id<"ws">,
  mailboxId: Id<"mbx">,
  fields: { cursor: string; lastReadAt: number },
): Promise<void> {
  await db.batch([
    db.forWorkspace(workspaceId).insert(mailboxSyncs, {
      mailboxId,
      ...fields,
      lastResyncAt: null,
      watchExpiresAt: null,
      watchRenewAt: null,
    }),
  ]);
}

export async function updateSyncState(
  db: Database,
  workspaceId: Id<"ws">,
  mailboxId: Id<"mbx">,
  changes: Partial<
    Pick<SyncState, "cursor" | "lastReadAt" | "lastResyncAt" | "watchExpiresAt" | "watchRenewAt">
  >,
): Promise<void> {
  await db.batch([
    db
      .forWorkspace(workspaceId)
      .update(mailboxSyncs, changes, eq(mailboxSyncs.mailboxId, mailboxId)),
  ]);
}
