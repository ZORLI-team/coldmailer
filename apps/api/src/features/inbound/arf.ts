/**
 * Complaint reports (RFC 5965, the Abuse Reporting Format; CR-169): a
 * `multipart/report; report-type=feedback-report` message a mail provider
 * sends when someone marks an email as spam. Its `message/feedback-report`
 * part says what kind of feedback it is and, from some providers, who
 * complained; its copy of the email names the Message-ID. Only the types
 * that mean "I do not want this" are complaints: `not-spam` is the opposite,
 * and `auth-failure` is a DMARC failure report. Gmail sends no such reports.
 */
import { COMPLAINT_FEEDBACK_TYPES } from "@ce/core/events";
import type { Email } from "postal-mime";
import { addressOfField, copiedMessageId, fieldGroups, headerValue, textOf } from "./report.ts";

export type FeedbackType = (typeof COMPLAINT_FEEDBACK_TYPES)[number];

export interface ComplaintReport {
  /** Null when it is feedback that is no complaint. */
  readonly feedbackType: FeedbackType | null;
  /** The Message-ID of the email complained about, when the report names it. */
  readonly complainedMessageId: string | null;
  /** Who complained, lower case; empty when the provider hides it. */
  readonly recipients: readonly string[];
}

function isFeedbackReport(email: Email): boolean {
  const type = headerValue(email, "content-type")?.toLowerCase() ?? "";
  return type.startsWith("multipart/report") && type.includes("feedback-report");
}

/** Reads a feedback report; null when the message is not one. */
export function readComplaintReport(email: Email): ComplaintReport | null {
  if (!isFeedbackReport(email)) return null;
  const part = email.attachments.find((each) => each.mimeType === "message/feedback-report");
  const text = part === undefined ? "" : textOf(part);
  const [fields] = fieldGroups(text);
  const type = fields?.get("feedback-type")?.trim().toLowerCase();
  // Original-Rcpt-To may be given once for each recipient (RFC 5965, 3.2).
  const recipients = [...text.matchAll(/^original-rcpt-to:(.*)$/gimu)].flatMap((match) => {
    const address = addressOfField(match[1]);
    return address === null ? [] : [address];
  });
  return {
    feedbackType: COMPLAINT_FEEDBACK_TYPES.find((each) => each === type) ?? null,
    complainedMessageId: copiedMessageId(email),
    recipients: [...new Set(recipients)],
  };
}
