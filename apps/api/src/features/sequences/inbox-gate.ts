/**
 * Whether a mailbox's inbox was read lately (CR-191), asked before each
 * follow-up: while it cannot be read, the prospect may have answered, or
 * asked to stop, without anyone knowing. The inbound sync notes the time of
 * every successful read, so a read that fails, a sign-in that no longer
 * works and a sync that does not run all count, after
 * INBOX_UNREAD_HOLD_MINUTES.
 */
import { INBOX_UNREAD_HOLD_MINUTES } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import { MS_PER_MINUTE } from "@ce/core/time";
import { eq, mailboxSyncs, type Database } from "@ce/db";

/** Answers whether the mailbox's replies are known up to about `now`. */
export type InboxGate = (
  db: Database,
  workspaceId: Id<"ws">,
  mailboxId: string,
  now: number,
) => Promise<boolean>;

export const inboxReadLately: InboxGate = async (db, workspaceId, mailboxId, now) => {
  const [sync] = await db.forWorkspace(workspaceId).select(mailboxSyncs, {
    where: eq(mailboxSyncs.mailboxId, mailboxId),
    limit: 1,
  });
  return sync !== undefined && now - sync.lastReadAt <= INBOX_UNREAD_HOLD_MINUTES * MS_PER_MINUTE;
};
