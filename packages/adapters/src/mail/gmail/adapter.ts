/**
 * The Gmail mailbox adapter (F-019): sends through the Gmail API in the
 * message's thread (AC-F019-1: the Gmail thread id plus In-Reply-To and
 * References, rendered by the shared `renderMime`), reads changes from
 * Gmail's history (AC-F019-2), re-reads threads after the history expired
 * (AC-F019-3) and, when the provider app turned push on, starts and stops
 * the mailbox's Gmail watch. Gmail keeps a copy of every message it sends in
 * Sent itself. It passes the shared contract suite against the fake Gmail
 * (AC-F019-4).
 */
import { AppError } from "@ce/core/errors";
import { parseWith } from "@ce/core/validation";
import { MAIL_ERRORS } from "../contract/errors.ts";
import { renderMime } from "../contract/mime.ts";
import { handOver } from "../contract/submission.ts";
import type { MailPlaceFinder } from "../contract/placement.ts";
import type { MailboxAdapter, MailboxAdapterContext, SendReceipt } from "../contract/types.ts";
import { outgoingMailSchema } from "../contract/types.ts";
import { gmailApi } from "./api.ts";
import { textBytes, toBase64Url } from "./base64.ts";
import { readHistory } from "./history.ts";
import type { GmailConfig } from "./manifest.ts";
import { gmailPlaceOf } from "./place.ts";
import { currentHistoryId, resyncThreads } from "./resync.ts";
import { emptySchema, profileSchema, sentSchema, watchSchema } from "./schemas.ts";

export interface GmailWatch {
  /** The history id the watch starts from. */
  readonly historyId: string;
  /** When Gmail ends the watch, in milliseconds since the epoch. */
  readonly expiresAt: number;
}

export interface GmailMailboxAdapter extends MailboxAdapter, MailPlaceFinder {
  /** Asks Gmail to push the mailbox's inbox changes to the app's Pub/Sub topic. */
  watch(): Promise<GmailWatch>;
  /** Ends the mailbox's watch. */
  stopWatch(): Promise<void>;
}

function mustHave<T>(value: T | null, path: string): T {
  if (value === null) throw new AppError(MAIL_ERRORS.badResponse, { details: { path } });
  return value;
}

export function createGmailAdapter(
  context: MailboxAdapterContext & { readonly config: GmailConfig },
): GmailMailboxAdapter {
  const api = gmailApi(context);

  return {
    provider: "google",
    async verify() {
      mustHave(await api({ path: "/profile" }, profileSchema), "/profile");
    },
    async send(input): Promise<SendReceipt> {
      const mail = parseWith(outgoingMailSchema, input, {
        source: "outgoing mail",
        error: MAIL_ERRORS.rejected,
      });
      const sentAt = context.now();
      const raw = toBase64Url(textBytes(renderMime(mail, { date: sentAt })));
      const submit = (body: Readonly<Record<string, string>>) =>
        handOver(() => api({ method: "POST", path: "/messages/send", body }, sentSchema));
      const threadId = mail.providerThreadId;
      const inThread = threadId === null ? null : await submit({ raw, threadId });
      // The conversation was deleted in Gmail: it goes on its own, and the reply
      // headers still thread it for whoever gets it (CR-220).
      const sent = mustHave(inThread ?? (await submit({ raw })), "/messages/send");
      return {
        messageId: mail.messageId,
        providerMessageId: sent.id,
        providerThreadId: sent.threadId,
        sentAt: new Date(sentAt).toISOString(),
      };
    },
    currentPosition: () => currentHistoryId(api),
    readChanges: (cursor, options) => readHistory(api, cursor, options),
    resync: (threads) => resyncThreads(api, threads),
    placeOf: (messageId) => gmailPlaceOf(api, messageId),
    close: () => Promise.resolve(),
    async watch() {
      const topicName = context.config.pushTopic;
      if (topicName === null)
        throw new AppError(MAIL_ERRORS.rejected, { details: { reason: "push_off" } });
      const answer = mustHave(
        await api(
          { method: "POST", path: "/watch", body: { topicName, labelIds: ["INBOX"] } },
          watchSchema,
        ),
        "/watch",
      );
      return { historyId: answer.historyId, expiresAt: Number(answer.expiration) };
    },
    async stopWatch() {
      await api({ method: "POST", path: "/stop" }, emptySchema);
    },
  };
}
