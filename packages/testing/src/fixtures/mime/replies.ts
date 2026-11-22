/**
 * Replies as real mail clients write them: Gmail (multipart/alternative,
 * quoted-printable), Outlook ("RE:", Thread-Index, base64 parts), Apple Mail
 * replying to all with a colleague in Cc (format=flowed), a webmail reply
 * that dropped In-Reply-To and References with a German "AW:" encoded
 * subject, and an out-of-office auto-reply.
 */
import {
  base64Lines,
  CRLF,
  domainOf,
  encodedWord,
  message,
  parties,
  party,
  quoted,
  quotedPrintable,
  rfc5322Date,
  token,
  type MimeParty,
} from "./headers.ts";

export interface MimeFixture {
  /** The raw RFC 5322 message, CRLF line ends. */
  readonly raw: string;
  /** Its Message-ID, with angle brackets. */
  readonly messageId: string;
}

export interface ReplyInput {
  /** Who replies (the prospect). */
  readonly from: MimeParty;
  /** Who it goes to (the mailbox). */
  readonly to: MimeParty;
  readonly cc?: readonly MimeParty[];
  /** The subject of the message replied to; the reply adds its own prefix. */
  readonly subject: string;
  /** The Message-ID replied to. */
  readonly inReplyTo: string;
  /** References of the message replied to; the reply appends `inReplyTo`. */
  readonly references?: readonly string[];
  readonly text: string;
  /** The text of the message replied to, quoted below the reply. */
  readonly quote?: string;
  /** Milliseconds since the epoch. */
  readonly at: number;
  readonly messageId?: string;
}

function referencesOf(input: ReplyInput): string {
  return [...(input.references ?? []), input.inReplyTo].join(CRLF + " ");
}

/** A Gmail reply: multipart/alternative, quoted-printable text and HTML. */
export function gmailReply(input: ReplyInput): MimeFixture {
  const messageId = input.messageId ?? `<CA+${token(30)}@mail.gmail.com>`;
  const boundary = `000000000000${token(16)}`;
  const attribution = `On ${rfc5322Date(input.at)}, ${party(input.to)} wrote:`;
  const text = `${input.text}${CRLF}${CRLF}${attribution}${CRLF}${quoted(input.quote ?? "")}`;
  const html = `<div dir="ltr">${input.text.replace(/\n/g, "<br>")}</div><br><div class="gmail_quote">${attribution}</div>`;
  const raw = message(
    [
      ["MIME-Version", "1.0"],
      ["Date", rfc5322Date(input.at, -300)],
      ["References", referencesOf(input)],
      ["In-Reply-To", input.inReplyTo],
      ["Message-ID", messageId],
      ["Subject", `Re: ${input.subject}`],
      ["From", party(input.from)],
      ["To", party(input.to)],
      ["Cc", input.cc && input.cc.length > 0 ? parties(input.cc) : null],
      ["Content-Type", `multipart/alternative; boundary="${boundary}"`],
    ],
    [
      `--${boundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      "Content-Transfer-Encoding: quoted-printable",
      "",
      quotedPrintable(text),
      `--${boundary}`,
      'Content-Type: text/html; charset="UTF-8"',
      "Content-Transfer-Encoding: quoted-printable",
      "",
      quotedPrintable(html),
      `--${boundary}--`,
    ],
  );
  return { raw, messageId };
}

/** An Outlook reply: "RE:", Thread-Topic and Thread-Index, base64 text and HTML. */
export function outlookReply(input: ReplyInput): MimeFixture {
  const messageId =
    input.messageId ??
    `<${token(12).toUpperCase()}@${token(8).toUpperCase()}.namprd04.prod.outlook.com>`;
  const boundary = `_000_${token(20)}_`;
  const text = `${input.text}${CRLF}${CRLF}From: ${input.to.name}${CRLF}Subject: ${input.subject}${CRLF}${CRLF}${input.quote ?? ""}`;
  const raw = message(
    [
      ["From", party(input.from)],
      ["To", party(input.to)],
      ["Cc", input.cc && input.cc.length > 0 ? parties(input.cc) : null],
      ["Subject", `RE: ${input.subject}`],
      ["Thread-Topic", input.subject],
      ["Thread-Index", `AQHZ${token(20)}==`],
      ["Date", rfc5322Date(input.at, 60)],
      ["Message-ID", messageId],
      ["References", referencesOf(input)],
      ["In-Reply-To", input.inReplyTo],
      ["Accept-Language", "en-US"],
      ["Content-Language", "en-US"],
      ["X-MS-Has-Attach", ""],
      ["Content-Type", `multipart/alternative; boundary="${boundary}"`],
      ["MIME-Version", "1.0"],
    ],
    [
      `--${boundary}`,
      'Content-Type: text/plain; charset="utf-8"',
      "Content-Transfer-Encoding: base64",
      "",
      base64Lines(text),
      "",
      `--${boundary}`,
      'Content-Type: text/html; charset="utf-8"',
      "Content-Transfer-Encoding: base64",
      "",
      base64Lines(`<html><body><p>${input.text}</p></body></html>`),
      "",
      `--${boundary}--`,
    ],
  );
  return { raw, messageId };
}

/** Apple Mail replying to all: the colleagues in Cc, format=flowed plain text. */
export function replyAll(input: ReplyInput & { readonly cc: readonly MimeParty[] }): MimeFixture {
  const messageId =
    input.messageId ?? `<${crypto.randomUUID().toUpperCase()}@${domainOf(input.from.address)}>`;
  const raw = message(
    [
      ["Content-Type", "text/plain; charset=utf-8; format=flowed"],
      ["Content-Transfer-Encoding", "7bit"],
      ["Mime-Version", "1.0 (Mac OS X Mail 16.0)"],
      ["Subject", `Re: ${input.subject}`],
      ["From", party(input.from)],
      ["In-Reply-To", input.inReplyTo],
      ["Date", rfc5322Date(input.at, 120)],
      ["Cc", parties(input.cc)],
      ["To", party(input.to)],
      ["References", referencesOf(input)],
      ["Message-Id", messageId],
      ["X-Mailer", "Apple Mail (2.3774.600.62)"],
    ],
    [
      input.text,
      "",
      `> On ${rfc5322Date(input.at)}, ${input.to.name} wrote:`,
      quoted(input.quote ?? ""),
    ],
  );
  return { raw, messageId };
}

/**
 * A webmail reply that kept neither In-Reply-To nor References, with a
 * German "AW:" prefix in an encoded subject: only the sender and the subject
 * can place it.
 */
export function headerlessReply(
  input: Omit<ReplyInput, "inReplyTo" | "references"> & { readonly prefix?: string },
): MimeFixture {
  const messageId =
    input.messageId ?? `<${token(16)}.${String(input.at)}@webmail.${domainOf(input.from.address)}>`;
  const raw = message(
    [
      ["Return-Path", `<${input.from.address}>`],
      ["Message-ID", messageId],
      ["Date", rfc5322Date(input.at, 60)],
      ["From", party(input.from)],
      ["To", party(input.to)],
      ["Subject", encodedWord(`${input.prefix ?? "AW:"} ${input.subject}`)],
      ["MIME-Version", "1.0"],
      ["Content-Type", "text/plain; charset=UTF-8"],
      ["Content-Transfer-Encoding", "quoted-printable"],
    ],
    [quotedPrintable(input.text)],
  );
  return { raw, messageId };
}

/** An out-of-office auto-reply (Auto-Submitted, X-Autoreply), in the thread. */
export function autoReply(input: ReplyInput): MimeFixture {
  const messageId = input.messageId ?? `<auto-${token(16)}@${domainOf(input.from.address)}>`;
  const raw = message(
    [
      ["From", party(input.from)],
      ["To", party(input.to)],
      ["Subject", `Automatic reply: ${input.subject}`],
      ["Date", rfc5322Date(input.at)],
      ["Message-ID", messageId],
      ["In-Reply-To", input.inReplyTo],
      ["References", referencesOf(input)],
      ["Auto-Submitted", "auto-replied"],
      ["X-Autoreply", "yes"],
      ["Precedence", "auto_reply"],
      ["MIME-Version", "1.0"],
      ["Content-Type", "text/plain; charset=us-ascii"],
    ],
    [input.text],
  );
  return { raw, messageId };
}
