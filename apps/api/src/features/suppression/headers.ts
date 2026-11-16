/**
 * The unsubscribe headers every cold email carries (AC-F023-1, RFC 2369 and
 * RFC 8058; docs/REFERENCE.md, Unsubscribe):
 *
 *   List-Unsubscribe: <https://<host>/u/{token}>, <mailto:<mailbox>?subject=unsubscribe>
 *   List-Unsubscribe-Post: List-Unsubscribe=One-Click
 *
 * The send interface (T-030) adds them to every cold email before the
 * provider signs it, so DKIM covers them. The host is the platform's own
 * (the API's base URL) until T-060 picks the workspace's tracking domain
 * here. A reply to the mailto address is recognised by triage (T-033).
 */
import type { Id } from "@ce/core/ids";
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
  /** The origin the link points at, such as https://api.example.com. */
  baseUrl: string;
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
export function unsubscribeMailto(mailbox: string): string {
  return `mailto:${mailbox.trim()}?subject=${UNSUBSCRIBE_MAILTO_SUBJECT}`;
}

/** Whether a reply's subject is the mailto unsubscribe (with or without a reply prefix). */
export function isMailtoUnsubscribe(subject: string): boolean {
  const bare = subject.trim().replace(/^((re|aw|sv|antw?)\s*:\s*)+/i, "");
  return bare.toLowerCase() === UNSUBSCRIBE_MAILTO_SUBJECT;
}

/** The List-Unsubscribe and List-Unsubscribe-Post headers for one cold email. */
export async function unsubscribeHeaders(
  request: UnsubscribeHeaderRequest,
): Promise<UnsubscribeHeaders> {
  const token = await createUnsubscribeToken(request.masterKey, {
    workspaceId: request.workspaceId,
    addressHash: await addressHashOf(request.recipient),
    messageId: request.messageId,
  });
  return {
    "List-Unsubscribe": `<${unsubscribeUrl(request.baseUrl, token)}>, <${unsubscribeMailto(request.mailbox)}>`,
    "List-Unsubscribe-Post": ONE_CLICK_POST,
  };
}
