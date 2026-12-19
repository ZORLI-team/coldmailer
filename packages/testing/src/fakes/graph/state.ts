/**
 * The fake Graph's mail world: accounts with their inbox, Sent Items and
 * Junk Email (no Archive folder, so a mailbox without one is covered),
 * conversations threaded by In-Reply-To and References (as Exchange keeps a
 * reply in its conversation), what the API sent, the mail subscriptions,
 * and the delta tokens a folder's changes are read with.
 */
import type { MailHeaders } from "../gmail/headers.ts";
import { fromBase64Url, textBytes, toBase64Url, bytesText } from "../gmail/headers.ts";

/** The well-known folders the fake keeps: the inbox, Sent Items and Junk Email. */
export const GRAPH_FOLDERS = Object.freeze(["inbox", "sentitems", "junkemail"] as const);
export type GraphFolder = (typeof GRAPH_FOLDERS)[number];

export interface GraphMessage {
  readonly id: string;
  readonly conversationId: string;
  readonly folder: GraphFolder;
  /** When it arrived (inbox) or was sent (Sent Items), in milliseconds. */
  readonly receivedAt: number;
  /** The order it was stored in, across the account. */
  readonly seq: number;
  readonly raw: Uint8Array;
  readonly headers: MailHeaders;
}

export interface GraphAccount {
  readonly id: string;
  readonly address: string;
  readonly name: string;
  /**
   * A `mail` attribute a tenant admin typed for a user with no mailbox: the
   * user's `/me` then shows it as `mail`, with no proxy addresses. Unset for
   * a real mailbox, whose `mail` is its primary SMTP address.
   */
  readonly directoryMail?: string;
  readonly messages: GraphMessage[];
  /** Bumped to expire every delta token issued so far (410 Gone). */
  deltaEpoch: number;
}

export interface GraphSubmission {
  readonly address: string;
  readonly raw: Uint8Array;
  /** `sendMail` for a new message, `reply` for Graph's reply action. */
  readonly via: "sendMail" | "reply";
  /** The id of the message replied to, for `reply`. */
  readonly replyTo: string | null;
}

export interface GraphSubscription {
  readonly id: string;
  readonly address: string;
  readonly resource: string;
  readonly changeType: string;
  readonly notificationUrl: string;
  readonly lifecycleNotificationUrl: string | null;
  readonly clientState: string | null;
  expiresAt: number;
  removed: boolean;
  reauthorizationRequired: boolean;
}

export interface GraphWorld {
  readonly accounts: Map<string, GraphAccount>;
  readonly submissions: GraphSubmission[];
  readonly subscriptions: Map<string, GraphSubscription>;
  nextSeq: number;
  nextId: number;
}

export function emptyWorld(): GraphWorld {
  return { accounts: new Map(), submissions: [], subscriptions: new Map(), nextSeq: 0, nextId: 0 };
}

/** An id shaped like Graph's: long, opaque, base64url characters. */
export function newGraphId(world: GraphWorld, prefix: string): string {
  world.nextId += 1;
  return `${prefix}${String(world.nextId).padStart(8, "0")}AAA`;
}

export function addAccount(
  world: GraphWorld,
  address: string,
  name: string,
  directoryMail?: string,
): GraphAccount {
  const key = address.toLowerCase();
  const existing = world.accounts.get(key);
  if (existing) return existing;
  const account: GraphAccount = {
    id: newGraphId(world, "user-"),
    address: key,
    name,
    ...(directoryMail === undefined ? {} : { directoryMail: directoryMail.toLowerCase() }),
    messages: [],
    deltaEpoch: 1,
  };
  world.accounts.set(key, account);
  return account;
}

/** The conversation a message joins: that of a message it answers, else a new one. */
function conversationOf(world: GraphWorld, account: GraphAccount, headers: MailHeaders): string {
  const answered = [headers.inReplyTo, ...headers.references].filter(Boolean);
  for (const id of answered) {
    const found = account.messages.find((message) => message.headers.messageId === id);
    if (found) return found.conversationId;
  }
  return newGraphId(world, "AAQkConv");
}

export interface InsertInput {
  readonly raw: Uint8Array;
  readonly headers: MailHeaders;
  readonly folder: GraphFolder;
  readonly at: number;
  /** Graph's reply action keeps the replied message's conversation. */
  readonly conversationId?: string;
}

export function insertMessage(
  world: GraphWorld,
  account: GraphAccount,
  input: InsertInput,
): GraphMessage {
  world.nextSeq += 1;
  const message: GraphMessage = {
    id: newGraphId(world, "AAMkMsg"),
    conversationId: input.conversationId ?? conversationOf(world, account, input.headers),
    folder: input.folder,
    receivedAt: input.at,
    seq: world.nextSeq,
    raw: input.raw,
    headers: input.headers,
  };
  account.messages.push(message);
  return message;
}

/**
 * Where a delta round stands: the epoch it was issued in, the folder, the
 * last message order answered, the end of the round (`upTo`, null for a
 * delta link waiting for new changes) and the initial round's received-after
 * filter.
 */
export interface DeltaToken {
  readonly epoch: number;
  readonly folder: GraphFolder;
  readonly after: number;
  readonly upTo: number | null;
  readonly since: number | null;
}

export function encodeToken(token: DeltaToken): string {
  return toBase64Url(textBytes(JSON.stringify(token)));
}

export function decodeToken(text: string): DeltaToken | null {
  const bytes = fromBase64Url(text);
  if (bytes === null) return null;
  try {
    const value = JSON.parse(bytesText(bytes)) as Partial<DeltaToken>;
    if (typeof value.epoch !== "number" || typeof value.after !== "number") return null;
    const folder = GRAPH_FOLDERS.find((name) => name === value.folder);
    if (folder === undefined) return null;
    return {
      epoch: value.epoch,
      folder,
      after: value.after,
      upTo: typeof value.upTo === "number" ? value.upTo : null,
      since: typeof value.since === "number" ? value.since : null,
    };
  } catch {
    return null;
  }
}
