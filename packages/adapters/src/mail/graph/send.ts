/**
 * Sending through Graph with the message's own MIME (rendered by the shared
 * `renderMime`, so the Message-ID, thread headers and List-Unsubscribe
 * headers are ours). A reply uses Graph's reply action on the message it
 * answers (AC-F044-1), found by its Message-ID, so Outlook keeps it in that
 * conversation; a first email, or a reply whose message the mailbox no
 * longer holds, goes out with `sendMail`. Graph saves the copy in Sent Items
 * itself; the receipt names it when Graph already lists it, and leaves it
 * out when the lookup fails, since the message was sent either way.
 */
import { parseWith } from "@ce/core/validation";
import { MAIL_ERRORS } from "../contract/errors.ts";
import { renderMime } from "../contract/mime.ts";
import { handOver } from "../contract/submission.ts";
import type { MailboxAdapterContext, OutgoingMail, SendReceipt } from "../contract/types.ts";
import { outgoingMailSchema } from "../contract/types.ts";
import type { GraphApi } from "./api.ts";
import { textBytes, toBase64 } from "./base64.ts";
import { MESSAGE_FIELDS, odataString } from "./messages.ts";
import { emptySchema, messageListSchema, type MessageRef } from "./schemas.ts";

/** The mailbox's newest message with this Message-ID, preferring the given conversation. */
async function findMessage(
  api: GraphApi,
  messageId: string,
  path: string,
  conversationId: string | null,
): Promise<MessageRef | null> {
  const query = new URLSearchParams({
    $select: MESSAGE_FIELDS,
    $filter: `internetMessageId eq ${odataString(messageId)}`,
  });
  const list = await api.json({ url: `${path}?${query.toString()}` }, messageListSchema);
  const found = list?.value ?? [];
  return found.find((ref) => ref.conversationId === conversationId) ?? found.at(-1) ?? null;
}

export async function sendMail(
  api: GraphApi,
  context: MailboxAdapterContext,
  input: OutgoingMail,
): Promise<SendReceipt> {
  const mail = parseWith(outgoingMailSchema, input, {
    source: "outgoing mail",
    error: MAIL_ERRORS.rejected,
  });
  const sentAt = context.now();
  const mime = toBase64(textBytes(renderMime(mail, { date: sentAt })));
  const answered =
    mail.inReplyTo === null
      ? null
      : await findMessage(api, mail.inReplyTo, "/me/messages", mail.providerThreadId);
  const url =
    answered === null ? "/me/sendMail" : `/me/messages/${encodeURIComponent(answered.id)}/reply`;
  await handOver(() => api.json({ method: "POST", url, mime }, emptySchema));
  // The message went: a failed look for its Sent Items copy must not fail
  // the send, or it would be retried and sent twice (CR-139).
  const copy = await findMessage(
    api,
    mail.messageId,
    "/me/mailFolders/sentitems/messages",
    answered?.conversationId ?? mail.providerThreadId,
  ).catch(() => null);
  return {
    messageId: mail.messageId,
    providerMessageId: copy?.id ?? null,
    providerThreadId:
      copy?.conversationId ?? answered?.conversationId ?? mail.providerThreadId ?? null,
    sentAt: new Date(sentAt).toISOString(),
  };
}
