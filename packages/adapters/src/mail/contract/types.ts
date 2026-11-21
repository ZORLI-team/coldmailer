/**
 * The MailboxAdapter contract: what every mail adapter (Gmail, Microsoft
 * 365, SMTP and IMAP) offers the MailboxCoordinator, and the shapes that
 * cross the boundary. Values coming back from an adapter are parsed with the
 * schemas below before they are used (CL-CODE-04); the shared contract suite
 * (`./test/suite.ts`) checks each adapter against its fake from @ce/testing.
 *
 * Rules every adapter keeps:
 * - Reading starts at the moment of connecting: `currentPosition()` reads no
 *   history (docs/REFERENCE.md, onboarding order).
 * - A cursor is opaque to everyone but the adapter that issued it.
 * - A sent message is left in the mailbox's Sent folder, so the person's own
 *   mail app shows it (AC-F020-3).
 * - Only encrypted connections: the socket type below cannot say "off"
 *   (AC-F020-1), and HTTP APIs are reached over https.
 * - Failures are AppErrors with the codes in `./errors.ts`; no token or
 *   password ever appears in an error, a log line or a result.
 */
import { z } from "zod";

/** The providers a mailbox connects through; the same values as the `mailboxes.provider` column. */
export const MAIL_PROVIDERS = Object.freeze(["google", "microsoft", "smtp"] as const);
export type MailProvider = (typeof MAIL_PROVIDERS)[number];

const NO_LINE_BREAK = /^[^\r\n]*$/;
/** An RFC 5322 Message-ID with its angle brackets: `<local@domain>`. */
export const messageIdSchema = z.string().regex(/^<[^<>\s@]+@[^<>\s@]+>$/);
const headerName = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]*$/);
const headerText = z.string().regex(NO_LINE_BREAK);

/** Headers the adapter writes itself from the message's fields; `headers` may not set them. */
export const RESERVED_HEADERS = Object.freeze([
  "from",
  "to",
  "cc",
  "bcc",
  "subject",
  "date",
  "message-id",
  "in-reply-to",
  "references",
  "mime-version",
  "content-type",
  "content-transfer-encoding",
]);

export const mailAddressSchema = z.strictObject({
  address: z.email(),
  name: headerText.min(1).nullable(),
});
export type MailAddress = z.infer<typeof mailAddressSchema>;

/**
 * One message to send. The caller picks the Message-ID (stored before the
 * send, so a reply can always be matched to it) and builds the thread
 * headers; `providerThreadId` keeps a reply in the provider's own thread
 * where it has one (Gmail's thread id, AC-F019-1).
 */
export const outgoingMailSchema = z.strictObject({
  messageId: messageIdSchema,
  from: mailAddressSchema,
  to: z.array(mailAddressSchema).min(1),
  cc: z.array(mailAddressSchema),
  subject: headerText,
  text: z.string(),
  html: z.string().nullable(),
  /** Extra headers, for example List-Unsubscribe and List-Unsubscribe-Post. */
  headers: z
    .record(headerName, headerText)
    .refine((headers) => Object.keys(headers).every((name) => !isReservedHeader(name)), {
      message: "A reserved header is set through its own field.",
    }),
  inReplyTo: messageIdSchema.nullable(),
  references: z.array(messageIdSchema),
  providerThreadId: z.string().min(1).nullable(),
});
export type OutgoingMail = z.infer<typeof outgoingMailSchema>;

export function isReservedHeader(name: string): boolean {
  return RESERVED_HEADERS.includes(name.toLowerCase());
}

/** What the provider accepted. */
export const sendReceiptSchema = z.strictObject({
  /** The Message-ID the message went out with. */
  messageId: messageIdSchema,
  /** The provider's id of the sent copy (Gmail message id, IMAP `<uidvalidity>:<uid>` in Sent). */
  providerMessageId: z.string().min(1).nullable(),
  /** The provider's thread, where it has threads; null for SMTP and IMAP. */
  providerThreadId: z.string().min(1).nullable(),
  sentAt: z.iso.datetime(),
});
export type SendReceipt = z.infer<typeof sendReceiptSchema>;

/** Where a fetched message sits: the inbox, or Sent (a copy of something the mailbox sent). */
export const MAIL_FOLDERS = Object.freeze(["inbox", "sent"] as const);
export type MailFolder = (typeof MAIL_FOLDERS)[number];

/** One message read from the mailbox, as its raw RFC 5322 bytes. Parsing is the sync's job. */
export const fetchedMailSchema = z.strictObject({
  providerMessageId: z.string().min(1),
  providerThreadId: z.string().min(1).nullable(),
  folder: z.enum(MAIL_FOLDERS),
  receivedAt: z.iso.datetime(),
  raw: z.custom<Uint8Array>((value) => value instanceof Uint8Array),
});
export type FetchedMail = z.infer<typeof fetchedMailSchema>;

/** An opaque position in the mailbox's changes (Gmail history id, IMAP UIDVALIDITY and UID, Graph delta link). */
export const syncCursorSchema = z.string().min(1);
export type SyncCursor = z.infer<typeof syncCursorSchema>;

export const changeBatchSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("changes"),
    /** Oldest first; at most the `limit` asked for. */
    messages: z.array(fetchedMailSchema),
    /** Read from here next time. */
    cursor: syncCursorSchema,
    /** True when more changes wait behind `cursor`. */
    more: z.boolean(),
  }),
  /**
   * The provider no longer knows the cursor (Gmail history expired, IMAP
   * UIDVALIDITY changed, Graph delta reset): re-read the open outreach
   * threads with `resync` (AC-F019-3, AC-F020-2).
   */
  z.strictObject({ kind: z.literal("expired") }),
]);
export type ChangeBatch = z.infer<typeof changeBatchSchema>;

/** One stored outreach thread to re-read: its provider thread, if any, and its known Message-IDs. */
export const threadLocatorSchema = z
  .strictObject({
    providerThreadId: z.string().min(1).nullable(),
    messageIds: z.array(messageIdSchema),
  })
  .refine((thread) => thread.providerThreadId !== null || thread.messageIds.length > 0, {
    message: "A thread is located by its provider thread id or its Message-IDs.",
  });
export type ThreadLocator = z.infer<typeof threadLocatorSchema>;

export const resyncResultSchema = z.strictObject({
  /** Every message of the given threads the mailbox still holds, oldest first; nothing else. */
  messages: z.array(fetchedMailSchema),
  /** A fresh cursor: the mailbox as it is now. */
  cursor: syncCursorSchema,
});
export type ResyncResult = z.infer<typeof resyncResultSchema>;

export interface ReadOptions {
  /** Most messages answered at once. */
  readonly limit: number;
}

export interface MailboxAdapter {
  readonly provider: MailProvider;
  /** Signs in and reads nothing: throws `mail.unauthorized` when the credentials are refused. */
  verify(): Promise<void>;
  /** Sends one message in its thread and leaves a copy in Sent. */
  send(mail: OutgoingMail): Promise<SendReceipt>;
  /** The mailbox as it is now; no history is read. */
  currentPosition(): Promise<SyncCursor>;
  /** What arrived after `cursor`, oldest first. */
  readChanges(cursor: SyncCursor, options: ReadOptions): Promise<ChangeBatch>;
  /** Re-reads the given threads after an expired cursor, and answers a fresh cursor. */
  resync(threads: readonly ThreadLocator[]): Promise<ResyncResult>;
  /** Closes open connections, if the adapter keeps any. */
  close(): Promise<void>;
}

/** A TCP socket as Workers' `connect()` from `cloudflare:sockets` answers it. */
export interface TcpSocket {
  readonly readable: ReadableStream<Uint8Array>;
  readonly writable: WritableStream<Uint8Array>;
  readonly opened: Promise<unknown>;
  readonly closed: Promise<void>;
  close(): Promise<void>;
  /** Upgrades a `starttls` socket; the old socket is not used again. */
  startTls(): TcpSocket;
}

/** Workers' `connect()`, narrowed so plaintext cannot be asked for (AC-F020-1). */
export type TcpConnect = (
  address: { hostname: string; port: number },
  options: { secureTransport: "on" | "starttls"; allowHalfOpen: boolean },
) => TcpSocket;

/** A mail server, as T-023 stores it: `tls` from the first byte (465, 993) or `starttls` (587). */
export interface MailServerAddress {
  readonly host: string;
  readonly port: number;
  readonly security: "tls" | "starttls";
}

export type MailCredentials =
  | {
      readonly kind: "oauth";
      /** The current access token; the coordinator refreshes it (T-022). */
      accessToken(): Promise<string>;
    }
  | {
      readonly kind: "password";
      readonly username: string;
      readonly password: string;
      readonly smtp: MailServerAddress;
      readonly imap: MailServerAddress;
    };

/** What a mailbox adapter's factory is given. */
export interface MailboxAdapterContext<Config = unknown> {
  readonly mailbox: { readonly id: string; readonly address: string };
  /** The adapter's settings, parsed with its manifest's config schema. */
  readonly config: Config;
  readonly credentials: MailCredentials;
  /** HTTP for API adapters; tests pass a fake's. */
  readonly fetch: typeof fetch;
  /** TCP for SMTP and IMAP; Workers pass `connect` from `cloudflare:sockets`, tests a fake's. */
  readonly connect: TcpConnect;
  /** Milliseconds since the epoch; tests pass a fake clock. */
  now(): number;
}
