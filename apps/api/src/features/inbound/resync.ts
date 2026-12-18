/**
 * After the provider forgot the cursor (Gmail history expired, IMAP
 * UIDVALIDITY changed: AC-F019-3, AC-F020-2), the mailbox's outreach
 * threads are re-read instead of its whole history: the RESYNC_THREADS_MAX
 * most recently active threads, each located by its provider thread id and
 * the Message-IDs it holds. What comes back goes through the usual ingest,
 * so messages already stored are duplicates and change nothing.
 */
import { RESYNC_THREADS_MAX } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import type { MailboxAdapter, ThreadLocator } from "@ce/adapters";
import { and, desc, eq, messages, threads, type Database, inJsonList } from "@ce/db";

/** Where the mailbox's recent outreach threads are, for the adapter's `resync`. */
export async function threadLocators(
  db: Database,
  workspaceId: Id<"ws">,
  mailboxId: Id<"mbx">,
): Promise<ThreadLocator[]> {
  const workspace = db.forWorkspace(workspaceId);
  const recent = await workspace.select(threads, {
    where: eq(threads.mailboxId, mailboxId),
    orderBy: [desc(threads.lastMessageAt)],
    limit: RESYNC_THREADS_MAX,
  });
  if (recent.length === 0) return [];
  // Within the mailbox's index range (workspace, mailbox); a re-read is rare.
  const rows = await workspace.select(messages, {
    where: and(
      eq(messages.mailboxId, mailboxId),
      inJsonList(
        messages.threadId,
        recent.map((thread) => thread.id),
      ),
    ),
  });
  return recent
    .map((thread) => ({
      providerThreadId: thread.providerThreadId,
      messageIds: rows.filter((row) => row.threadId === thread.id).map((row) => row.rfcMessageId),
    }))
    .filter((locator) => locator.providerThreadId !== null || locator.messageIds.length > 0);
}

/** Re-reads the threads; answers what the mailbox still holds of them and a fresh cursor. */
export async function resyncThreads(
  db: Database,
  adapter: MailboxAdapter,
  workspaceId: Id<"ws">,
  mailboxId: Id<"mbx">,
) {
  const locators = await threadLocators(db, workspaceId, mailboxId);
  if (locators.length === 0) return { messages: [], cursor: await adapter.currentPosition() };
  return await adapter.resync(locators);
}
