/**
 * Reading one Gmail message as raw RFC 5322 bytes, and the folder it counts
 * as: Sent for a message the mailbox sent (label SENT), the inbox for any
 * other mail it received, wherever it sits (CR-139): a reply archived,
 * filtered past the inbox, marked as spam or deleted before the sync read it
 * is still a reply. Drafts and chats are neither, and are not answered.
 */
import { AppError } from "@ce/core/errors";
import { MAIL_ERRORS } from "../contract/errors.ts";
import type { FetchedMail, MailFolder } from "../contract/types.ts";
import type { GmailApi } from "./api.ts";
import { fromBase64Url } from "./base64.ts";
import { rawMessageSchema } from "./schemas.ts";

/** Labels of mail that was never sent or received. */
const NOT_MAIL = new Set(["DRAFT", "CHAT"]);

export function folderOf(labels: readonly string[]): MailFolder | null {
  if (labels.includes("SENT")) return "sent";
  if (labels.some((label) => NOT_MAIL.has(label))) return null;
  return "inbox";
}

/** The message as fetched mail, or null when it is gone or in no folder we read. */
export async function fetchMessage(api: GmailApi, id: string): Promise<FetchedMail | null> {
  const message = await api(
    { path: `/messages/${encodeURIComponent(id)}`, query: { format: "raw" } },
    rawMessageSchema,
  );
  if (message === null) return null;
  const folder = folderOf(message.labelIds ?? []);
  if (folder === null) return null;
  const raw = fromBase64Url(message.raw);
  if (raw === null) throw new AppError(MAIL_ERRORS.badResponse, { details: { part: "raw" } });
  return {
    providerMessageId: message.id,
    providerThreadId: message.threadId,
    folder,
    receivedAt: new Date(Number(message.internalDate)).toISOString(),
    raw,
  };
}
