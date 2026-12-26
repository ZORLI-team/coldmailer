/**
 * Where a mailbox's reading stands (`mailbox_syncs`): the adapter's cursor,
 * kept after every read so a run that stops part way resumes from the last
 * batch it stored, and Gmail's watch times. Only the mailbox's coordinator
 * writes it, one sync at a time.
 */
import { SYNC_MESSAGE_ATTEMPTS_MAX } from "@ce/core/constants";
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
    Omit<SyncState, "workspaceId" | "mailboxId" | "createdAt" | "updatedAt" | "version">
  >,
): Promise<void> {
  await db.batch([
    db
      .forWorkspace(workspaceId)
      .update(mailboxSyncs, changes, eq(mailboxSyncs.mailboxId, mailboxId)),
  ]);
}

/** A run read the mailbox: it is no longer failing. */
export const READ_OK = Object.freeze({ failingSince: null, lastErrorCode: null });

/**
 * A run failed with `code` at `now`; the failing time stays the first
 * failure's. Answers whether the run before failed with the same code.
 */
export async function syncFailed(
  db: Database,
  workspaceId: Id<"ws">,
  mailboxId: Id<"mbx">,
  code: string,
  now: number,
): Promise<boolean> {
  const state = await syncStateOf(db, workspaceId, mailboxId);
  if (state === null) return false;
  await updateSyncState(db, workspaceId, mailboxId, {
    failingSince: state.failingSince ?? now,
    lastErrorCode: code,
  });
  return state.lastErrorCode === code;
}

/**
 * The message failed to store in this run (CR-139). Answers true once it has
 * failed SYNC_MESSAGE_ATTEMPTS_MAX runs in a row: the sync then skips it, so
 * one unreadable message cannot stop the mailbox's reading for good.
 */
export async function messageFailed(
  db: Database,
  state: SyncState & { readonly workspaceId: Id<"ws">; readonly mailboxId: Id<"mbx"> },
  providerMessageId: string,
): Promise<boolean> {
  const attempts = (state.heldMessageId === providerMessageId ? state.heldAttempts : 0) + 1;
  const skip = attempts >= SYNC_MESSAGE_ATTEMPTS_MAX;
  const held = skip
    ? { heldMessageId: null, heldAttempts: 0 }
    : { heldMessageId: providerMessageId, heldAttempts: attempts };
  await updateSyncState(db, state.workspaceId, state.mailboxId, held);
  return skip;
}
