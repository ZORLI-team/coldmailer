/**
 * Handing a claimed message to its mailbox's adapter (AC-F024-1,
 * AC-F024-4). The adapter is given the message's own Message-ID, so a
 * retry of the same message carries the same one. An OAuth provider that
 * refuses the access token (`mail.unauthorized`) is tried once more with a
 * refreshed token. When the receipt has no Sent copy (an SMTP host whose
 * IMAP APPEND failed), the copy is tried once more with `saveSentCopy`
 * (CR-044); the message has left either way. The raw message, rendered
 * exactly as the adapter rendered it, is stored in R2.
 */
import {
  MAIL_ERRORS,
  renderMime,
  sendReceiptSchema,
  type MailboxAdapter,
  type OutgoingMail,
  type SendReceipt,
} from "@ce/adapters";
import { isAppError, toAppError } from "@ce/core/errors";
import type { Logger } from "@ce/core/logger";
import { parseWith } from "@ce/core/validation";
import type { OpenedMailbox } from "./mailbox-adapter.ts";

/** An adapter that can save a Sent copy again (the SMTP and IMAP adapter). */
interface SentCopySaver {
  saveSentCopy(mail: OutgoingMail, sentAt: number): Promise<string | null>;
}

function canSaveCopy(adapter: MailboxAdapter): adapter is MailboxAdapter & SentCopySaver {
  return "saveSentCopy" in adapter && typeof adapter.saveSentCopy === "function";
}

function isUnauthorized(error: unknown): boolean {
  return isAppError(error) && error.code === MAIL_ERRORS.unauthorized.code;
}

/** Sends through the adapter; throws the adapter's AppError when the provider did not take it. */
export async function deliver(
  opened: OpenedMailbox,
  mail: OutgoingMail,
  logger: Logger,
): Promise<SendReceipt> {
  let receipt: SendReceipt;
  try {
    receipt = await opened.adapter.send(mail);
  } catch (error) {
    if (opened.tokenRefused === null || !isUnauthorized(error)) throw error;
    opened.tokenRefused();
    receipt = await opened.adapter.send(mail);
  }
  receipt = parseWith(sendReceiptSchema, receipt, { source: "send receipt" });
  if (receipt.providerMessageId !== null || !canSaveCopy(opened.adapter)) return receipt;
  try {
    const copy = await opened.adapter.saveSentCopy(mail, Date.parse(receipt.sentAt));
    logger.info("sent copy saved again", { outcome: copy === null ? "not_saved" : "saved" });
    return { ...receipt, providerMessageId: copy };
  } catch (error) {
    // The message has left: a copy that cannot be saved never fails the send.
    const { code, kind } = toAppError(error);
    logger.warn("sent copy not saved", { code, kind });
    return receipt;
  }
}

/** The message's bytes, as the adapter rendered them at `sentAt`. */
export function rawOf(mail: OutgoingMail, receipt: SendReceipt): string {
  return renderMime(mail, { date: Date.parse(receipt.sentAt) });
}

/** Stores the raw copy in R2; answers its key, or null (logged) when R2 refused it. */
export async function storeRaw(
  blobs: R2Bucket,
  key: string,
  raw: string,
  logger: Logger,
): Promise<string | null> {
  try {
    await blobs.put(key, raw, { httpMetadata: { contentType: "message/rfc822" } });
    return key;
  } catch (error) {
    const { code, kind } = toAppError(error);
    logger.error("raw message not stored", { code, kind });
    return null;
  }
}
