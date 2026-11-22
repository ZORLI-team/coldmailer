/**
 * Delivery status notifications (RFC 3464) as the big senders write them:
 * Postfix (message/delivery-status plus the whole original as
 * message/rfc822), Gmail's Mail Delivery Subsystem (X-Failed-Recipients,
 * only the original's headers as text/rfc822-headers), Exchange Online
 * (Status 5.1.10, the original's headers) and a delay warning (Action:
 * delayed, 4.4.7) that is not a failure.
 */
import { CRLF, domainOf, message, party, rfc5322Date, token, type MimeParty } from "./headers.ts";
import type { MimeFixture } from "./replies.ts";

export interface BounceInput {
  /** The mailbox that sent the original and receives the report. */
  readonly mailbox: MimeParty;
  /** The message that did not arrive. */
  readonly original: {
    readonly messageId: string;
    readonly to: MimeParty;
    readonly subject: string;
    readonly at: number;
  };
  readonly at: number;
  /** The enhanced status code; a permanent 5.1.1 unless given. */
  readonly status?: string;
}

function originalHeaders(input: BounceInput): string[] {
  const { original } = input;
  return [
    `From: ${party(input.mailbox)}`,
    `To: ${party(original.to)}`,
    `Subject: ${original.subject}`,
    `Date: ${rfc5322Date(original.at)}`,
    `Message-ID: ${original.messageId}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
  ];
}

/** Postfix: the human part, the per-recipient status and the full original. */
export function postfixBounce(input: BounceInput): MimeFixture {
  const host = `mx.${domainOf(input.original.to.address)}`;
  const reporter = `mail.${domainOf(input.mailbox.address)}`;
  const messageId = `<${token(14)}.${token(6)}@${reporter}>`;
  const boundary = `${token(12)}.${String(input.at)}/${reporter}`;
  const status = input.status ?? "5.1.1";
  const raw = message(
    [
      ["Return-Path", "<>"],
      ["Date", rfc5322Date(input.at)],
      ["From", `MAILER-DAEMON@${reporter} (Mail Delivery System)`],
      ["Subject", "Undelivered Mail Returned to Sender"],
      ["To", input.mailbox.address],
      ["Auto-Submitted", "auto-replied"],
      ["MIME-Version", "1.0"],
      [
        "Content-Type",
        `multipart/report; report-type=delivery-status;${CRLF}\tboundary="${boundary}"`,
      ],
      ["Content-Transfer-Encoding", "8bit"],
      ["Message-Id", messageId],
    ],
    [
      "This is a MIME-encapsulated message.",
      "",
      `--${boundary}`,
      "Content-Description: Notification",
      "Content-Type: text/plain; charset=us-ascii",
      "",
      `This is the mail system at host ${reporter}.`,
      "",
      "I'm sorry to have to inform you that your message could not",
      "be delivered to one or more recipients.",
      "",
      `<${input.original.to.address}>: host ${host} said: 550 ${status} <${input.original.to.address}>:`,
      "    Recipient address rejected: User unknown",
      "",
      `--${boundary}`,
      "Content-Description: Delivery report",
      "Content-Type: message/delivery-status",
      "",
      `Reporting-MTA: dns; ${reporter}`,
      `X-Postfix-Queue-ID: ${token(10).toUpperCase()}`,
      `Arrival-Date: ${rfc5322Date(input.original.at)}`,
      "",
      `Final-Recipient: rfc822; ${input.original.to.address}`,
      `Original-Recipient: rfc822;${input.original.to.address}`,
      "Action: failed",
      `Status: ${status}`,
      `Remote-MTA: dns; ${host}`,
      `Diagnostic-Code: smtp; 550 ${status} <${input.original.to.address}>: Recipient`,
      "    address rejected: User unknown",
      "",
      `--${boundary}`,
      "Content-Description: Undelivered Message",
      "Content-Type: message/rfc822",
      "",
      ...originalHeaders(input),
      "",
      "Hi there,",
      "",
      "Worth a short call next week?",
      "",
      `--${boundary}--`,
    ],
  );
  return { raw, messageId };
}

/** Gmail's Mail Delivery Subsystem: X-Failed-Recipients and the original's headers only. */
export function gmailBounce(input: BounceInput): MimeFixture {
  const messageId = `<${token(16)}.${token(8)}@mx.google.com>`;
  const boundary = `00000000000${token(16)}`;
  const status = input.status ?? "5.1.1";
  const raw = message(
    [
      ["Return-Path", "<>"],
      ["From", "Mail Delivery Subsystem <mailer-daemon@googlemail.com>"],
      ["To", input.mailbox.address],
      ["Auto-Submitted", "auto-replied"],
      ["Message-ID", messageId],
      ["Date", rfc5322Date(input.at, -480)],
      ["Subject", "Delivery Status Notification (Failure)"],
      ["References", input.original.messageId],
      ["In-Reply-To", input.original.messageId],
      ["X-Failed-Recipients", input.original.to.address],
      ["MIME-Version", "1.0"],
      ["Content-Type", `multipart/report; boundary="${boundary}"; report-type=delivery-status`],
    ],
    [
      `--${boundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      "",
      "** Address not found **",
      "",
      `Your message wasn't delivered to ${input.original.to.address} because the address couldn't be found, or is unable to receive mail.`,
      "",
      `--${boundary}`,
      "Content-Type: message/delivery-status",
      "",
      "Reporting-MTA: dns; googlemail.com",
      `Received-From-MTA: dns; ${input.mailbox.address}`,
      `Arrival-Date: ${rfc5322Date(input.original.at)}`,
      "",
      `Final-Recipient: rfc822; ${input.original.to.address}`,
      "Action: failed",
      `Status: ${status}`,
      `Diagnostic-Code: smtp; 550-${status} The email account that you tried to reach does not exist.`,
      `Last-Attempt-Date: ${rfc5322Date(input.at, -480)}`,
      "",
      `--${boundary}`,
      "Content-Type: text/rfc822-headers",
      "",
      ...originalHeaders(input),
      "",
      `--${boundary}--`,
    ],
  );
  return { raw, messageId };
}

/** Exchange Online's non-delivery report: Status 5.1.10 and the original's headers. */
export function exchangeBounce(input: BounceInput): MimeFixture {
  const messageId = `<${token(8)}-${token(4)}-${token(4)}@${token(8).toUpperCase()}.prod.outlook.com>`;
  const boundary = `${token(8)}-${token(4)}-${token(4)}`;
  const status = input.status ?? "5.1.10";
  const raw = message(
    [
      ["From", "postmaster@outlook.com"],
      ["To", party(input.mailbox)],
      ["Date", rfc5322Date(input.at)],
      ["Content-Type", `multipart/report; report-type=delivery-status; boundary="${boundary}"`],
      ["MIME-Version", "1.0"],
      ["Message-ID", messageId],
      ["Subject", `Undeliverable: ${input.original.subject}`],
      ["Auto-Submitted", "auto-replied"],
      ["Content-Language", "en-US"],
    ],
    [
      `--${boundary}`,
      'Content-Type: text/plain; charset="us-ascii"',
      "",
      "Your message couldn't be delivered. The address wasn't found at the destination domain.",
      "",
      `--${boundary}`,
      "Content-Type: message/delivery-status",
      "",
      "Reporting-MTA: dns;DM6PR04MB1234.namprd04.prod.outlook.com",
      `Received-From-MTA: dns;${domainOf(input.mailbox.address)}`,
      `Arrival-Date: ${rfc5322Date(input.original.at)}`,
      "",
      `Original-Recipient: rfc822;${input.original.to.address}`,
      `Final-Recipient: rfc822;${input.original.to.address}`,
      "Action: failed",
      `Status: ${status}`,
      `Diagnostic-Code: smtp;550 ${status} RESOLVER.ADR.RecipientNotFound; Recipient not found by SMTP address lookup`,
      "",
      `--${boundary}`,
      "Content-Type: text/rfc822-headers",
      "",
      ...originalHeaders(input),
      "",
      `--${boundary}--`,
    ],
  );
  return { raw, messageId };
}

/** A delay warning: the server is still trying (Action: delayed, 4.4.7); not a failure. */
export function delayedBounce(input: BounceInput): MimeFixture {
  const reporter = `mail.${domainOf(input.mailbox.address)}`;
  const messageId = `<${token(14)}@${reporter}>`;
  const boundary = `${token(12)}/${reporter}`;
  const status = input.status ?? "4.4.7";
  const raw = message(
    [
      ["Date", rfc5322Date(input.at)],
      ["From", `MAILER-DAEMON@${reporter} (Mail Delivery System)`],
      ["Subject", "Delayed Mail (still being retried)"],
      ["To", input.mailbox.address],
      ["Auto-Submitted", "auto-generated"],
      ["MIME-Version", "1.0"],
      ["Content-Type", `multipart/report; report-type=delivery-status; boundary="${boundary}"`],
      ["Message-Id", messageId],
    ],
    [
      `--${boundary}`,
      "Content-Type: text/plain; charset=us-ascii",
      "",
      "Your message could not be delivered for 4 hours. It will be retried.",
      "",
      `--${boundary}`,
      "Content-Type: message/delivery-status",
      "",
      `Reporting-MTA: dns; ${reporter}`,
      "",
      `Final-Recipient: rfc822; ${input.original.to.address}`,
      "Action: delayed",
      `Status: ${status}`,
      `Will-Retry-Until: ${rfc5322Date(input.at + 86_400_000)}`,
      "",
      `--${boundary}`,
      "Content-Type: text/rfc822-headers",
      "",
      ...originalHeaders(input),
      "",
      `--${boundary}--`,
    ],
  );
  return { raw, messageId };
}
