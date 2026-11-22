/**
 * The fake Gmail's mailboxes: messages with labels, threads, and a history
 * log with an expiry floor. Threading follows Gmail's documented rules: a
 * message joins a thread only when it references a message in it
 * (In-Reply-To or References) and the subjects match once "Re:" and "Fwd:"
 * are set aside; a sent message must also name the thread (`threadId`).
 */
import type { MailHeaders } from "./headers.ts";

export interface GmailMessage {
  readonly id: string;
  readonly threadId: string;
  readonly labelIds: Set<string>;
  readonly raw: Uint8Array;
  readonly internalDate: number;
  readonly historyId: number;
  readonly headers: MailHeaders;
}

export interface HistoryRecord {
  readonly id: number;
  readonly message: { id: string; threadId: string; labelIds: string[] };
}

export interface GmailAccount {
  readonly address: string;
  readonly name: string;
  /** In arrival order. */
  readonly messages: GmailMessage[];
  readonly history: HistoryRecord[];
  /** History ids below this are gone: `history.list` answers 404 for them. */
  historyFloor: number;
  historyId: number;
  watch: { topicName: string; expiration: number } | null;
}

export interface GmailWorld {
  readonly accounts: Map<string, GmailAccount>;
  /** Messages sent through the API, in order, for every account. */
  readonly submissions: { address: string; messageId: string; raw: Uint8Array }[];
  nextHistoryId: number;
  nextMessage: number;
}

/** Gmail's history ids are large numbers; the fake starts here so they look like it. */
const FIRST_HISTORY_ID = 100_000;
const FIRST_MESSAGE = 0x18c0_0000;

export function emptyWorld(): GmailWorld {
  return {
    accounts: new Map(),
    submissions: [],
    nextHistoryId: FIRST_HISTORY_ID,
    nextMessage: FIRST_MESSAGE,
  };
}

export function addAccount(world: GmailWorld, address: string, name: string): GmailAccount {
  const key = address.toLowerCase();
  const existing = world.accounts.get(key);
  if (existing) return existing;
  world.nextHistoryId += 1;
  const account: GmailAccount = {
    address: key,
    name,
    messages: [],
    history: [],
    historyFloor: 0,
    historyId: world.nextHistoryId,
    watch: null,
  };
  world.accounts.set(key, account);
  return account;
}

export function normalizeSubject(subject: string | undefined): string {
  let text = (subject ?? "").trim();
  for (;;) {
    const stripped = text.replace(/^(re|fwd?|aw|sv)\s*:\s*/i, "");
    if (stripped === text) return text.toLowerCase();
    text = stripped;
  }
}

/** The thread a message joins under Gmail's rules, or null for a new one. */
function threadFor(
  account: GmailAccount,
  headers: MailHeaders,
  requestedThreadId: string | null,
  mustName: boolean,
): string | null {
  const referenced = new Set([headers.inReplyTo ?? "", ...headers.references].filter(Boolean));
  const subject = normalizeSubject(headers.subject);
  const match = [...account.messages]
    .reverse()
    .find(
      (message) =>
        message.headers.messageId !== undefined &&
        referenced.has(message.headers.messageId) &&
        normalizeSubject(message.headers.subject) === subject &&
        (!mustName || message.threadId === requestedThreadId),
    );
  return match?.threadId ?? null;
}

export interface InsertInput {
  raw: Uint8Array;
  headers: MailHeaders;
  labelIds: string[];
  at: number;
  /** For sends: the thread the API call named. Sends join a thread only when they name it. */
  threadId?: string | null;
}

export function insertMessage(
  world: GmailWorld,
  account: GmailAccount,
  input: InsertInput,
): GmailMessage {
  world.nextMessage += 1;
  world.nextHistoryId += 1;
  const id = world.nextMessage.toString(16).padStart(16, "0");
  const isSend = input.threadId !== undefined;
  const threadId =
    (isSend && input.threadId === null
      ? null
      : threadFor(account, input.headers, input.threadId ?? null, isSend)) ?? id;
  const message: GmailMessage = {
    id,
    threadId,
    labelIds: new Set(input.labelIds),
    raw: input.raw,
    internalDate: input.at,
    historyId: world.nextHistoryId,
    headers: input.headers,
  };
  account.messages.push(message);
  account.historyId = world.nextHistoryId;
  account.history.push({
    id: world.nextHistoryId,
    message: { id, threadId, labelIds: [...message.labelIds] },
  });
  return message;
}

export function findMessage(account: GmailAccount, id: string): GmailMessage | undefined {
  return account.messages.find((message) => message.id === id);
}
