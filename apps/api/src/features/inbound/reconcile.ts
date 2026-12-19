/**
 * Stuck sends, looked for on their own (CR-139): a crash between claiming a
 * message (`sending`) and the provider's answer used to leave it for a
 * person, even when it went out. Each read of the mailbox now asks the
 * provider for the Sent copies of its messages stuck for SEND_STUCK_MINUTES
 * and claimed within SEND_RECONCILE_HOURS (at most RESYNC_THREADS_MAX), by
 * their Message-IDs. A copy found goes through the usual ingest, which
 * settles the message `sent` (`../send/stuck.ts`); one never found stays
 * for a person to settle.
 */
import { RESYNC_THREADS_MAX, SEND_RECONCILE_HOURS, SEND_STUCK_MINUTES } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import {
  MAIL_ERRORS,
  resyncResultSchema,
  type FetchedMail,
  type MailboxAdapter,
} from "@ce/adapters";
import { and, eq, gte, lte, messages, type Database } from "@ce/db";

const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;

/** The Sent copies the provider holds of the mailbox's stuck sends; none when nothing is stuck. */
export async function stuckCopies(
  db: Database,
  adapter: Pick<MailboxAdapter, "resync">,
  ids: { readonly workspaceId: Id<"ws">; readonly mailboxId: Id<"mbx"> },
  now: number,
): Promise<readonly FetchedMail[]> {
  const since = now - SEND_RECONCILE_HOURS * MS_PER_HOUR;
  // The mailbox's index on its creation time bounds the read; a claim is never older.
  const stuck = await db.forWorkspace(ids.workspaceId).select(messages, {
    where: and(
      eq(messages.mailboxId, ids.mailboxId),
      gte(messages.createdAt, since),
      eq(messages.status, "sending"),
      gte(messages.updatedAt, since),
      lte(messages.updatedAt, now - SEND_STUCK_MINUTES * MS_PER_MINUTE),
    ),
    limit: RESYNC_THREADS_MAX,
  });
  if (stuck.length === 0) return [];
  const found = parseWith(
    resyncResultSchema,
    await adapter.resync([
      { providerThreadId: null, messageIds: stuck.map((row) => row.rfcMessageId) },
    ]),
    { source: "stuck sends", error: MAIL_ERRORS.badResponse },
  );
  return found.messages;
}
