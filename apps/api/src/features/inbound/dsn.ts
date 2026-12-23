/**
 * Delivery status reports (RFC 3464, AC-F025-3): a `multipart/report;
 * report-type=delivery-status` message whose `message/delivery-status` part
 * lists, per recipient, the Action and the enhanced Status code. The message
 * that bounced is named by the Message-ID in the report's copy of it
 * (`message/rfc822` or `text/rfc822-headers`), else by the report's own
 * In-Reply-To or References (Gmail sets them). A recipient that `failed`
 * with a 5.x.x status (or none) is a hard bounce; `delayed` or 4.x.x is soft.
 * X-Failed-Recipients (Gmail, Exim) names the recipients when no part does,
 * and marks a plain-text bounce as a report too, with the status and the
 * bounced Message-ID its text quotes (CR-166).
 */
import type { Attachment, Email } from "postal-mime";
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
const ADDRESS = /^[^\s@<>]+@[^\s@<>]+$/u;

function headerValue(email: Email, name: string): string | undefined {
  return email.headers.find((header) => header.key === name)?.value;
}

/** True for a delivery status report, by its content type or its X-Failed-Recipients. */
export function isDeliveryReport(email: Email): boolean {
  if (headerValue(email, FAILED_RECIPIENTS) !== undefined) return true;
  const type = headerValue(email, "content-type")?.toLowerCase() ?? "";
  return type.startsWith("multipart/report") && type.includes("delivery-status");
}

function textOf(attachment: Attachment): string {
  const { content } = attachment;
  return typeof content === "string" ? content : new TextDecoder().decode(content);
}

/** RFC 822-style field groups: blank lines separate groups, folded lines continue a field. */
function fieldGroups(text: string): Map<string, string>[] {
  const groups: Map<string, string>[] = [];
  let current = new Map<string, string>();
  let last: string | null = null;
  for (const line of text.split(/\r?\n/u)) {
    if (line.trim() === "") {
      if (current.size > 0) groups.push(current);
      current = new Map();
      last = null;
    } else if (/^\s/u.test(line) && last !== null) {
      current.set(last, `${current.get(last) ?? ""} ${line.trim()}`);
    } else {
      const colon = line.indexOf(":");
      if (colon <= 0) continue;
      last = line.slice(0, colon).trim().toLowerCase();
      current.set(last, line.slice(colon + 1).trim());
    }
  }
  if (current.size > 0) groups.push(current);
  return groups;
}

/** `rfc822; someone@example.com` to the lower-case address, or null. */
function addressOfField(value: string | undefined): string | null {
  if (value === undefined) return null;
  const address = (value.includes(";") ? value.slice(value.indexOf(";") + 1) : value)
    .trim()
    .replace(/^<|>$/gu, "")
    .toLowerCase();
  return ADDRESS.test(address) ? address : null;
}

/**
 * A failure is hard (the address is gone, so it is suppressed everywhere)
 * unless it is temporary (4.x.x) or a policy refusal (5.7.x: spam filtering,
 * DMARC, a block on the sender), which says nothing about the address and
 * counts as soft (CR-139).
 */
function kindOf(action: string, status: string | null): BounceKind | null {
  if (action === "failed")
    return status?.startsWith("4") === true || status?.startsWith("5.7.") === true
      ? "soft"
      : "hard";
  if (action === "delayed") return "soft";
  return null;
}

function recipientsOf(report: Attachment | undefined): BouncedRecipient[] {
  if (report === undefined) return [];
  const [, ...perRecipient] = fieldGroups(textOf(report));
  return perRecipient.flatMap((fields) => {
    const original = addressOfField(fields.get("original-recipient"));
    const address = addressOfField(fields.get("final-recipient")) ?? original;
    const raw = fields.get("status")?.split(/\s/u)[0] ?? "";
    const status = STATUS.test(raw) ? raw : null;
    const kind = kindOf(fields.get("action")?.toLowerCase() ?? "", status);
    return address === null || kind === null ? [] : [{ address, original, kind, status }];
  });
}

/** The Message-ID in the report's copy of the bounced message's headers. */
function copiedMessageId(email: Email): string | null {
  for (const part of email.attachments) {
    if (part.mimeType !== "message/rfc822" && part.mimeType !== "text/rfc822-headers") continue;
    const [head = ""] = textOf(part).split(/\r?\n\r?\n/u);
    const unfolded = head.replace(/\r?\n[ \t]+/gu, " ");
    const match = /^message-id:(.*)$/imu.exec(unfolded);
    const id = firstMessageId(match?.[1]);
    if (id !== null) return id;
  }
  return null;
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
