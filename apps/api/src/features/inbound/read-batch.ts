import { SYNC_READ_BATCH_MESSAGES } from "@ce/core/constants";
import { isAppError } from "@ce/core/errors";
import { MAIL_ANSWER_ERRORS } from "@ce/adapters/mail/smtp-imap";
import type { MailboxAdapter } from "@ce/adapters";

/**
 * One batch of changes. A batch whose answer is too large to read (two big
 * messages can pass IMAP_ANSWER_MAX_BYTES together) is read again one
 * message at a time, so it cannot stall the mailbox (CR-139).
 */
export async function readBatch(
  adapter: Pick<MailboxAdapter, "readChanges">,
  cursor: string,
): Promise<unknown> {
  try {
    return await adapter.readChanges(cursor, { limit: SYNC_READ_BATCH_MESSAGES });
  } catch (error) {
    if (!isAppError(error) || error.code !== MAIL_ANSWER_ERRORS.tooLarge.code) throw error;
    return await adapter.readChanges(cursor, { limit: 1 });
  }
}
