/**
 * What an earlier outcome, or a failure at the provider, means for a send
 * (CR-220): whether a person marked the message not sent, which ends its
 * tries, and whether a failure is the mailbox's rather than the message's,
 * which blocks the send until the mailbox is fixed instead of failing it.
 */
import { MAIL_ERRORS } from "@ce/adapters";
import type { AppError } from "@ce/core/errors";
import { parseId } from "@ce/core/ids";
import { blockReasonOf } from "./checks.ts";
import { SEND_ERRORS } from "./errors.ts";
import type { SendBlockReason, SendOutcome } from "./model.ts";
import type { MessageRow } from "./store.ts";
import { MARKED_FAILED } from "./stuck.ts";

/**
 * Whether a person said the message did not go, after it was asked for:
 * nothing sends it again by itself. One asked for since then (`askedAt`,
 * such as a reply approved again) goes.
 */
export function isMarkedNotSent(
  row: Pick<MessageRow, "status" | "failureCode" | "updatedAt">,
  askedAt: number | null,
): boolean {
  if (row.status !== "failed" || row.failureCode !== MARKED_FAILED) return false;
  return askedAt === null || askedAt <= row.updatedAt;
}

/** The answer for a message a person marked not sent. */
export function markedNotSent(row: Pick<MessageRow, "id">): SendOutcome {
  const messageId = parseId(row.id, "msg");
  return { outcome: "failed", messageId, code: MARKED_FAILED, retryable: false };
}

/** Sign-in failures: only the mailbox's owner can end them, by reconnecting it. */
const SIGN_IN_FAILURES: ReadonlySet<string> = new Set([
  MAIL_ERRORS.unauthorized.code,
  SEND_ERRORS.credentialsMissing.code,
]);

/**
 * Why the send is blocked after a failure that says something of the sender
 * or the recipient: the recipient opted out meanwhile, the sign-in was
 * refused, or the server takes no mail from this address now. Null for a
 * failure of the message itself.
 */
export function refusalOf(failure: AppError): SendBlockReason | null {
  if (blockReasonOf(failure)?.reason === "suppressed") return "suppressed";
  if (SIGN_IN_FAILURES.has(failure.code)) return "reconnect_needed";
  if (failure.code === MAIL_ERRORS.rejected.code && failure.details["during"] === "mail_from")
    return "mailbox_unusable";
  return null;
}
