/**
 * Delivery status reports (RFC 3464, AC-F025-3): a `multipart/report;
 * report-type=delivery-status` message whose `message/delivery-status` part
 * lists, per recipient, the Action and the enhanced Status code. The message
 * that bounced is named by the Message-ID in the report's copy of it
 * (`message/rfc822` or `text/rfc822-headers`), else by the report's own
 * In-Reply-To or References (Gmail sets them). A recipient that `failed`
 * with a 5.x.x status (or none) is a hard bounce; `delayed` or 4.x.x is soft,
 * as are the permanent codes that say nothing about the address (`kindOf`).
 * X-Failed-Recipients (Gmail, Exim) names the recipients when no part does,
 * and marks a plain-text bounce as a report too, with the status and the
 * bounced Message-ID its text quotes (CR-166).
 */
import type { Attachment, Email } from "postal-mime";
import { SENDER_LIMIT_STATUS, SENDER_REFUSED_STATUSES } from "../deliverability/problem.ts";
import {
  ADDRESS,
  addressOfField,
  copiedMessageId,
  fieldGroups,
  headerValue,
  textOf,
} from "./report.ts";
import { firstMessageId, messageIdsIn } from "./subject.ts";

export type BounceKind = "hard" | "soft";

export interface BouncedRecipient {
  /** Where delivery failed (Final-Recipient), lower case. */
  readonly address: string;
  /** The address the mail was sent to, when the report gives it: forwarding makes the two differ (CR-166). */
  readonly original: string | null;
  readonly kind: BounceKind;
  /** The enhanced status code, such as 5.1.1, when the report gives one. */
  readonly status: string | null;
}

export interface DeliveryReport {
  /** The Message-ID of the message that bounced, when the report names it. */
  readonly bouncedMessageId: string | null;
  readonly recipients: readonly BouncedRecipient[];
}

const STATUS = /^([245])\.\d{1,3}\.\d{1,3}$/u;
const FAILED_RECIPIENTS = "x-failed-recipients";
/** An enhanced status quoted in a bounce's text, never part of an IP address. */
const QUOTED_STATUS = /(?<![\d.])[45]\.\d{1,3}\.\d{1,3}(?![\d.]*\d)/u;

/** True for a delivery status report, by its content type or its X-Failed-Recipients. */
export function isDeliveryReport(email: Email): boolean {
  if (headerValue(email, FAILED_RECIPIENTS) !== undefined) return true;
  const type = headerValue(email, "content-type")?.toLowerCase() ?? "";
  return type.startsWith("multipart/report") && type.includes("delivery-status");
}

/**
 * Permanent codes that still say nothing about the address: a full mailbox,
 * our own daily limit, our address refused, and a message too large (CR-221).
 */
const SOFT_STATUSES = new Set([
  "5.2.2",
  SENDER_LIMIT_STATUS,
  ...SENDER_REFUSED_STATUSES,
  "5.2.3",
  "5.3.4",
]);
/** 5.7.x refuses by policy, 5.6.x refuses the message's content. */
const SOFT_CLASSES = /^(?:4\.|5\.[67]\.)/u;

/**
 * A failure is hard (the address is gone, so it is suppressed everywhere)
 * unless it is temporary (4.x.x), a policy refusal (5.7.x: spam filtering,
 * DMARC, a block on the sender; CR-139), about the message itself (5.6.x), a
 * full mailbox or the sender's own limit (CR-169), which say nothing about the address and count as soft.
 */
function kindOf(action: string, status: string | null): BounceKind | null {
  if (action === "failed")
    return status !== null && (SOFT_CLASSES.test(status) || SOFT_STATUSES.has(status))
      ? "soft"
      : "hard";
  if (action === "delayed") return "soft";
  return null;
}

/** A code that names no reason, and the words filters use in the text beside it. */
const NO_REASON = /^[45]\.0\.0$/u;
const SPAM_WORDS =
  /\b(?:spam|spamhaus|blocklist(?:ed)?|blacklist(?:ed)?|block list|reputation|unsolicited)\b/iu;

/**
 * The status, or x.7.0 (refused by policy) when the server gave no reason in
 * its code and its text says the email was taken for spam (CR-169).
 */
function statusOf(fields: ReadonlyMap<string, string>): string | null {
  const raw = fields.get("status")?.split(/\s/u)[0] ?? "";
  const status = STATUS.test(raw) ? raw : null;
  if (status !== null && !NO_REASON.test(status)) return status;
  if (!SPAM_WORDS.test(fields.get("diagnostic-code") ?? "")) return status;
  return status?.startsWith("4") === true ? "4.7.0" : "5.7.0";
}

function recipientsOf(report: Attachment | undefined): BouncedRecipient[] {
  if (report === undefined) return [];
  const [, ...perRecipient] = fieldGroups(textOf(report));
  return perRecipient.flatMap((fields) => {
    const original = addressOfField(fields.get("original-recipient"));
    const address = addressOfField(fields.get("final-recipient")) ?? original;
    const status = statusOf(fields);
    const kind = kindOf(fields.get("action")?.toLowerCase() ?? "", status);
    return address === null || kind === null ? [] : [{ address, original, kind, status }];
  });
}

/** The recipients X-Failed-Recipients names, with the status the bounce's text quotes. */
function failedRecipients(email: Email): BouncedRecipient[] {
  const status = QUOTED_STATUS.exec(email.text ?? "")?.[0] ?? null;
  const kind = kindOf("failed", status) ?? "hard";
  return (headerValue(email, FAILED_RECIPIENTS) ?? "")
    .split(",")
    .map((address) => address.trim().toLowerCase())
    .filter((address) => ADDRESS.test(address))
    .map((address) => ({ address, original: null, kind, status }));
}

/** The Message-ID in the headers a plain-text bounce quotes. */
function quotedMessageId(email: Email): string | null {
  return firstMessageId(/^[> \t]*message-id:(.*)$/imu.exec(email.text ?? "")?.[1]);
}

/** Reads a delivery status report; null when the message is not one. */
export function readDeliveryReport(email: Email): DeliveryReport | null {
  if (!isDeliveryReport(email)) return null;
  const report = email.attachments.find((part) => part.mimeType === "message/delivery-status");
  let recipients = recipientsOf(report);
  if (recipients.length === 0) recipients = failedRecipients(email);
  const named = [...messageIdsIn(email.inReplyTo), ...messageIdsIn(email.references)];
  const bouncedMessageId = copiedMessageId(email) ?? named[0] ?? quotedMessageId(email);
  return { bouncedMessageId, recipients };
}
