/**
 * The unsubscribe headers every cold email carries (AC-F023-1, RFC 2369 and
 * RFC 8058; docs/REFERENCE.md, Unsubscribe):
 *
 *   List-Unsubscribe: <https://<host>/u/{token}>, <mailto:<mailbox>?subject=unsubscribe%20<message id>>
 *   List-Unsubscribe-Post: List-Unsubscribe=One-Click
 *
 * The send interface (T-030) adds them to every cold email before the
 * provider signs it, so DKIM covers them. The host is the workspace's active
 * tracking domain when it has one (F-045, T-060: `trackingHostFor`, which
 * also serves `/u/` through `hosts/`), else the platform's own (the API's
 * base URL). A pending or paused domain is never used for new emails, and a
 * link already sent keeps working on the host it names. A reply to the
 * mailto address is recognised by triage (T-033), and the message id in its
 * subject says which email it answers, so the person we wrote to is
 * suppressed even when their mail app sends it from another address (CR-166).
 */
import { toAppError } from "@ce/core/errors";
import { idSchema, type Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import type { Database } from "@ce/db";
// Not the feature index: it reaches the event runtime, whose handlers (triage) import this file.
import { trackingHostFor } from "../tracking-domains/usable.ts";
import { addressHashOf } from "./address.ts";
import { createUnsubscribeToken } from "./token.ts";

/** Where `/u/{token}` is served on the platform host. */
export const UNSUBSCRIBE_PATH = "/u";
/** The subject of the mailto unsubscribe, which triage recognises. */
export const UNSUBSCRIBE_MAILTO_SUBJECT = "unsubscribe";
/** The exact List-Unsubscribe-Post value RFC 8058 requires. */
export const ONE_CLICK_POST = "List-Unsubscribe=One-Click";

export interface UnsubscribeHeaderRequest {
  /** MASTER_KEY, which signs the link's token. */
  masterKey: string | undefined;
  /** The platform's origin, such as https://api.example.com: the link's host without a tracking domain. */
  baseUrl: string;
  /** With the database, the workspace's active tracking domain is the link's host (T-060). */
  db?: Database;
  /** Where a tracking domain that cannot be read is logged (the platform host is used). */
  logger?: Logger;
  workspaceId: Id<"ws">;
  /** The recipient's address; only its hash goes into the link. */
  recipient: string;
  /** The sending mailbox's address, for the mailto form. */
  mailbox: string;
  /** The message being sent, when its id is known. */
  messageId: Id<"msg"> | null;
}

export interface UnsubscribeHeaders {
  "List-Unsubscribe": string;
  "List-Unsubscribe-Post": typeof ONE_CLICK_POST;
}

/** The one-click unsubscribe URL for a token. */
export function unsubscribeUrl(baseUrl: string, token: string): string {
  return new URL(`${UNSUBSCRIBE_PATH}/${token}`, baseUrl).toString();
}

/** The mailto form of the unsubscribe, to the sending mailbox. */
export function unsubscribeMailto(mailbox: string, messageId: Id<"msg"> | null): string {
  const named = messageId === null ? "" : `%20${messageId}`;
  return `mailto:${mailbox.trim()}?subject=${UNSUBSCRIBE_MAILTO_SUBJECT}${named}`;
}

const MAILTO_SUBJECT = new RegExp(
  `^${UNSUBSCRIBE_MAILTO_SUBJECT}(?:[\\s+]+(msg_[0-9a-z]{26}))?$`,
  "i",
);

function mailtoSubject(subject: string): RegExpExecArray | null {
  return MAILTO_SUBJECT.exec(subject.trim().replace(/^((re|aw|sv|antw?)\s*:\s*)+/i, ""));
}

/** Whether a reply's subject is the mailto unsubscribe (with or without a reply prefix). */
export function isMailtoUnsubscribe(subject: string): boolean {
  return mailtoSubject(subject) !== null;
}

/** The message a mailto unsubscribe names, or null when it names none. */
export function mailtoUnsubscribeOf(subject: string): Id<"msg"> | null {
  const id = mailtoSubject(subject)?.[1];
  if (id === undefined) return null;
  const parsed = idSchema("msg").safeParse(`msg_${id.slice("msg_".length).toUpperCase()}`);
  return parsed.success ? parsed.data : null;
}

/**
 * The origin of the workspace's unsubscribe links: `https://<tracking host>`
 * while it has an active tracking domain, else the platform's `baseUrl`.
 * The platform host always serves `/u/`, so a lookup that fails falls back
 * to it (logged) rather than holding up the send.
 */
export async function unsubscribeOrigin(
  request: Pick<UnsubscribeHeaderRequest, "baseUrl" | "db" | "logger" | "workspaceId">,
): Promise<string> {
  if (request.db === undefined) return request.baseUrl;
  try {
    const host = await trackingHostFor(request.db, request.workspaceId);
    return host === null ? request.baseUrl : `https://${host}`;
  } catch (error) {
    const { code, kind } = toAppError(error);
    request.logger?.warn("unsubscribe link on the platform host", { code, kind });
    return request.baseUrl;
  }
}

/** The recipient's own unsubscribe page, for the header and the footer's `{{unsubscribe_link}}` (CR-164). */
export async function unsubscribeLink(
  request: Omit<UnsubscribeHeaderRequest, "mailbox">,
): Promise<string> {
  const origin = await unsubscribeOrigin(request);
  const token = await createUnsubscribeToken(request.masterKey, {
    workspaceId: request.workspaceId,
    addressHash: await addressHashOf(request.recipient),
    messageId: request.messageId,
  });
  return unsubscribeUrl(origin, token);
}

/** The List-Unsubscribe and List-Unsubscribe-Post headers for one cold email. */
export async function unsubscribeHeaders(
  request: UnsubscribeHeaderRequest,
): Promise<UnsubscribeHeaders> {
  return {
    "List-Unsubscribe": `<${await unsubscribeLink(request)}>, <${unsubscribeMailto(request.mailbox, request.messageId)}>`,
    "List-Unsubscribe-Post": ONE_CLICK_POST,
  };
}
