/**
 * The SMTP and IMAP mailbox adapter (F-020): sends over SMTP submission
 * (465 with TLS, 587 upgraded with STARTTLS; never plaintext, AC-F020-1),
 * then APPENDs the same bytes to the Sent folder so the person's mail app
 * shows the message (AC-F020-3); reads the inbox and Sent above the last
 * seen UID and treats a UIDVALIDITY change as an expired cursor, re-reading
 * the open outreach threads by Message-ID (AC-F020-2). Every call opens its
 * own connections over Workers' TCP sockets and closes them before it
 * answers. It passes the shared contract suite against the fake SMTP and
 * IMAP servers (AC-F020-4).
 */
import { AppError } from "@ce/core/errors";
import { parseWith } from "@ce/core/validation";
import { MAIL_ERRORS } from "../contract/errors.ts";
import { renderMime } from "../contract/mime.ts";
import type { MailPlaceFinder } from "../contract/placement.ts";
import type {
  MailboxAdapter,
  MailboxAdapterContext,
  MailCredentials,
  OutgoingMail,
  SendReceipt,
} from "../contract/types.ts";
import { outgoingMailSchema } from "../contract/types.ts";
import type { ConnectionOptions } from "./connection.ts";
import { append, examine, findFolders, type ImapFolders } from "./imap/mailbox.ts";
import { ImapSession } from "./imap/session.ts";
import type { SmtpImapConfig } from "./manifest.ts";
import { currentCursor, readChangesFrom, resyncThreads } from "./read.ts";
import { imapPlaceOf } from "./place.ts";
import { SmtpSession } from "./smtp/session.ts";

type PasswordCredentials = Extract<MailCredentials, { kind: "password" }>;

export interface SmtpImapMailboxAdapter extends MailboxAdapter, MailPlaceFinder {
  /**
   * Appends a sent message to Sent again, for a send whose receipt has no
   * `providerMessageId` (the copy could not be saved). Pass the receipt's
   * `sentAt` so the copy has the same bytes. Answers the copy's id, or null.
   */
  saveSentCopy(mail: OutgoingMail, sentAt: number): Promise<string | null>;
}

function passwordCredentials(credentials: MailCredentials): PasswordCredentials {
  if (credentials.kind !== "password")
    throw new AppError(MAIL_ERRORS.unauthorized, { details: { reason: "password_required" } });
  return credentials;
}

/** The name the client gives in EHLO: the mailbox's domain. */
function clientName(address: string): string {
  return address.slice(address.lastIndexOf("@") + 1) || "localhost";
}

export function createSmtpImapAdapter(
  context: MailboxAdapterContext & { readonly config: SmtpImapConfig },
  options: ConnectionOptions = {},
): SmtpImapMailboxAdapter {
  const credentials = passwordCredentials(context.credentials);

  /** One signed-in IMAP session for `work`, closed whatever happens. */
  async function withImap<T>(
    work: (session: ImapSession, folders: ImapFolders) => Promise<T>,
  ): Promise<T> {
    const session = await ImapSession.open(context.connect, credentials.imap, options);
    try {
      await session.login(credentials.username, credentials.password);
      const result = await work(session, await findFolders(session));
      await session.logout();
      return result;
    } catch (error) {
      await session.close();
      throw error;
    }
  }

  async function withSmtp(work: (session: SmtpSession) => Promise<void>): Promise<void> {
    const name = clientName(context.mailbox.address);
    const session = await SmtpSession.open(context.connect, credentials.smtp, name, options);
    try {
      await session.authenticate(credentials.username, credentials.password);
      await work(session);
      await session.quit();
    } catch (error) {
      await session.close();
      throw error;
    }
  }

  /** APPENDs the sent bytes to Sent, marked read; null when there is no Sent folder or it failed. */
  async function appendSentCopy(raw: string): Promise<string | null> {
    try {
      return await withImap(async (session, { sent }) => {
        if (sent === null) return null;
        const landed = await append(session, sent, new TextEncoder().encode(raw));
        if (landed === null) return null;
        return `sent:${String(landed.uidValidity)}:${String(landed.uid)}`;
      });
    } catch (error) {
      // The message has left: a failed copy must not make the caller send it twice.
      if (error instanceof AppError) return null;
      throw error;
    }
  }

  return {
    provider: "smtp",
    async verify() {
      await withImap(async (session) => {
        await examine(session, "INBOX");
      });
      await withSmtp(() => Promise.resolve());
    },
    async send(input): Promise<SendReceipt> {
      const mail = parseWith(outgoingMailSchema, input, {
        source: "outgoing mail",
        error: MAIL_ERRORS.rejected,
      });
      const sentAt = context.now();
      const raw = renderMime(mail, { date: sentAt });
      const recipients = {
        to: mail.to.map((entry) => entry.address),
        cc: mail.cc.map((entry) => entry.address),
      };
      await withSmtp((session) => session.submit(mail.from.address, recipients, raw));
      return {
        messageId: mail.messageId,
        providerMessageId: await appendSentCopy(raw),
        providerThreadId: null,
        sentAt: new Date(sentAt).toISOString(),
      };
    },
    currentPosition: () => withImap((session, folders) => currentCursor(session, folders)),
    readChanges: (cursor, { limit }) =>
      withImap((session, folders) => readChangesFrom(session, folders, cursor, limit)),
    resync: (threads) => withImap((session, folders) => resyncThreads(session, folders, threads)),
    placeOf: (messageId) =>
      withImap((session, folders) => imapPlaceOf(session, folders, messageId)),
    close: () => Promise.resolve(),
    saveSentCopy(input, sentAt) {
      const mail = parseWith(outgoingMailSchema, input, {
        source: "outgoing mail",
        error: MAIL_ERRORS.rejected,
      });
      return appendSentCopy(renderMime(mail, { date: sentAt }));
    },
  };
}
