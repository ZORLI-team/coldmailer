/**
 * Forwards and fresh mail: a prospect forwarding the email to a colleague
 * with the mailbox in Cc, the colleague's reply to that forward (its
 * In-Reply-To names the forward, which was never stored; References still
 * carry the original), a new message that starts a conversation, and the
 * personal mail a mailbox also receives (a newsletter, a friend's note).
 */
import {
  CRLF,
  domainOf,
  message,
  parties,
  party,
  quotedPrintable,
  rfc5322Date,
  token,
  type MimeParty,
} from "./headers.ts";
import type { MimeFixture } from "./replies.ts";

export interface ForwardInput {
  /** Who forwards (the prospect). */
  readonly from: MimeParty;
  /** The colleague it goes to. */
  readonly to: MimeParty;
  /** Also told: usually the mailbox that wrote first. */
  readonly cc: readonly MimeParty[];
  /** The forwarded message: its sender, subject, Message-ID and text. */
  readonly original: {
    readonly from: MimeParty;
    readonly subject: string;
    readonly messageId: string;
    readonly text: string;
    readonly at: number;
  };
  readonly note: string;
  readonly at: number;
  readonly messageId?: string;
}

/** An inline forward (Gmail style) with the mailbox in Cc; References keep the original. */
export function forward(input: ForwardInput): MimeFixture {
  const messageId = input.messageId ?? `<CA+${token(30)}@mail.gmail.com>`;
  const { original } = input;
  const text = [
    input.note,
    "",
    "---------- Forwarded message ---------",
    `From: ${party(original.from)}`,
    `Date: ${rfc5322Date(original.at)}`,
    `Subject: ${original.subject}`,
    "",
    original.text,
  ].join(CRLF);
  const raw = message(
    [
      ["MIME-Version", "1.0"],
      ["Date", rfc5322Date(input.at, -300)],
      ["References", original.messageId],
      ["In-Reply-To", original.messageId],
      ["Message-ID", messageId],
      ["Subject", `Fwd: ${original.subject}`],
      ["From", party(input.from)],
      ["To", party(input.to)],
      ["Cc", parties(input.cc)],
      ["Content-Type", 'text/plain; charset="UTF-8"'],
      ["Content-Transfer-Encoding", "quoted-printable"],
    ],
    [quotedPrintable(text)],
  );
  return { raw, messageId };
}

export interface ForwardReplyInput {
  /** The colleague who replies. */
  readonly from: MimeParty;
  /** The mailbox. */
  readonly to: MimeParty;
  readonly cc: readonly MimeParty[];
  readonly subject: string;
  /** The forward replied to (never seen by the mailbox when it was not in Cc). */
  readonly forwardMessageId: string;
  /** The original message the forward carried. */
  readonly originalMessageId: string;
  readonly text: string;
  readonly at: number;
  readonly messageId?: string;
}

/** The colleague's reply to a forward: In-Reply-To the forward, References both. */
export function forwardReply(input: ForwardReplyInput): MimeFixture {
  const messageId = input.messageId ?? `<${token(20)}@${domainOf(input.from.address)}>`;
  const raw = message(
    [
      ["From", party(input.from)],
      ["To", party(input.to)],
      ["Cc", parties(input.cc)],
      ["Subject", `Re: Fwd: ${input.subject}`],
      ["Date", rfc5322Date(input.at, 330)],
      ["Message-ID", messageId],
      ["In-Reply-To", input.forwardMessageId],
      ["References", `${input.originalMessageId}${CRLF} ${input.forwardMessageId}`],
      ["MIME-Version", "1.0"],
      ["Content-Type", "text/plain; charset=utf-8"],
      ["Content-Transfer-Encoding", "8bit"],
    ],
    [input.text],
  );
  return { raw, messageId };
}

export interface NewMessageInput {
  readonly from: MimeParty;
  readonly to: MimeParty;
  readonly cc?: readonly MimeParty[];
  readonly subject: string;
  readonly text: string;
  readonly at: number;
  readonly messageId?: string;
  /** Leave the Message-ID header out (a few old scripts and servers do). */
  readonly withoutMessageId?: boolean;
}

/** A new message that starts a conversation: no In-Reply-To, no References. */
export function newMessage(input: NewMessageInput): MimeFixture {
  const messageId = input.messageId ?? `<${token(20)}@${domainOf(input.from.address)}>`;
  const raw = message(
    [
      ["From", party(input.from)],
      ["To", party(input.to)],
      ["Cc", input.cc && input.cc.length > 0 ? parties(input.cc) : null],
      ["Subject", input.subject],
      ["Date", rfc5322Date(input.at)],
      ["Message-ID", input.withoutMessageId === true ? null : messageId],
      ["MIME-Version", "1.0"],
      ["Content-Type", "text/plain; charset=utf-8"],
    ],
    [input.text],
  );
  return { raw, messageId };
}

/** A newsletter: bulk precedence, List-Id and List-Unsubscribe, HTML only. */
export function newsletter(input: {
  readonly from: MimeParty;
  readonly to: MimeParty;
  readonly subject: string;
  readonly at: number;
}): MimeFixture {
  const messageId = `<${token(24)}@mail.${domainOf(input.from.address)}>`;
  const raw = message(
    [
      ["From", party(input.from)],
      ["To", party(input.to)],
      ["Subject", input.subject],
      ["Date", rfc5322Date(input.at)],
      ["Message-ID", messageId],
      ["List-Id", `<weekly.${domainOf(input.from.address)}>`],
      ["List-Unsubscribe", `<https://${domainOf(input.from.address)}/unsubscribe/${token(12)}>`],
      ["Precedence", "bulk"],
      ["MIME-Version", "1.0"],
      ["Content-Type", 'text/html; charset="utf-8"'],
      ["Content-Transfer-Encoding", "quoted-printable"],
    ],
    [
      quotedPrintable(
        `<html><body><h1>${input.subject}</h1><p>This week in finance.</p></body></html>`,
      ),
    ],
  );
  return { raw, messageId };
}
