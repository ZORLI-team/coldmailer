/**
 * Complaint reports (RFC 5965, ARF) as a mail provider's feedback loop
 * writes them: a `multipart/report; report-type=feedback-report` message
 * with the feedback's fields and a copy of the email complained about.
 */
import type { BounceInput } from "./bounces.ts";
import { message, party, rfc5322Date, token } from "./headers.ts";
import type { MimeFixture } from "./replies.ts";

export interface ComplaintInput extends Omit<BounceInput, "status"> {
  /** `abuse` unless given. */
  readonly feedbackType?: string;
  /** The Original-Rcpt-To given, or null when the provider hides who complained. */
  readonly recipient: string | null;
}

export function complaintReport(input: ComplaintInput): MimeFixture {
  const messageId = `<${token(16)}@arf.mail.example>`;
  const boundary = `feedback-${token(12)}`;
  const { original } = input;
  const raw = message(
    [
      ["Date", rfc5322Date(input.at)],
      ["From", "Feedback Loop <feedback@arf.mail.example>"],
      ["To", input.mailbox.address],
      ["Subject", `FW: ${original.subject}`],
      ["Message-ID", messageId],
      ["MIME-Version", "1.0"],
      ["Content-Type", `multipart/report; report-type=feedback-report; boundary="${boundary}"`],
    ],
    [
      `--${boundary}`,
      "Content-Type: text/plain; charset=us-ascii",
      "",
      "This is an email abuse report for a message received from your domain.",
      "",
      `--${boundary}`,
      "Content-Type: message/feedback-report",
      "",
      `Feedback-Type: ${input.feedbackType ?? "abuse"}`,
      "User-Agent: Feedback/1.0",
      "Version: 1",
      `Original-Mail-From: <${input.mailbox.address}>`,
      ...(input.recipient === null ? [] : [`Original-Rcpt-To: <${input.recipient}>`]),
      `Arrival-Date: ${rfc5322Date(original.at)}`,
      "",
      `--${boundary}`,
      "Content-Type: message/rfc822",
      "",
      `From: ${party(input.mailbox)}`,
      "To: undisclosed-recipients:;",
      `Subject: ${original.subject}`,
      `Date: ${rfc5322Date(original.at)}`,
      `Message-ID: ${original.messageId}`,
      "",
      "Worth a short call next week?",
      "",
      `--${boundary}--`,
    ],
  );
  return { raw, messageId };
}
