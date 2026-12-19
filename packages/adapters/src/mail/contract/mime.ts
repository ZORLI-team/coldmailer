/**
 * Renders an OutgoingMail as an RFC 5322 message, the same way for every
 * adapter: Gmail sends it as `raw`, SMTP as DATA and IMAP appends it to
 * Sent. Header values are checked for line breaks by `outgoingMailSchema`;
 * text outside ASCII is encoded (RFC 2047 words, base64 bodies), and the
 * boundary is derived from the Message-ID, so a message renders the same
 * bytes every time (an idempotent retry sends the same message).
 */
import type { MailAddress, OutgoingMail } from "./types.ts";
import { outgoingMailSchema } from "./types.ts";

const CRLF = "\r\n";
/** RFC 2045: encoded lines are at most 76 characters. */
const BASE64_LINE = 76;
/**
 * RFC 2047 section 2: an encoded word is at most 75 characters. 45 UTF-8
 * bytes make 60 base64 characters, plus the 12 of `=?UTF-8?B?` and `?=`.
 */
const ENCODED_WORD_BYTES = 45;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const PRINTABLE_ASCII = /^[\x20-\x7e]*$/;
const ATOM_TEXT = /^[A-Za-z0-9!#$%&'*+\-/=?^_`{|}~ .]*$/;

export interface RenderOptions {
  /** The Date header, in milliseconds since the epoch. */
  readonly date: number;
}

/** The message's bytes as a string of CRLF lines. */
export function renderMime(input: OutgoingMail, options: RenderOptions): string {
  const mail = outgoingMailSchema.parse(input);
  const headers: string[] = [
    `From: ${formatAddress(mail.from)}`,
    `To: ${mail.to.map(formatAddress).join(", ")}`,
  ];
  if (mail.cc.length > 0) headers.push(`Cc: ${mail.cc.map(formatAddress).join(", ")}`);
  headers.push(
    `Subject: ${encodeWord(mail.subject)}`,
    `Date: ${formatDate(options.date)}`,
    `Message-ID: ${mail.messageId}`,
  );
  if (mail.inReplyTo !== null) headers.push(`In-Reply-To: ${mail.inReplyTo}`);
  if (mail.references.length > 0) headers.push(`References: ${mail.references.join(`${CRLF} `)}`);
  for (const [name, value] of Object.entries(mail.headers))
    headers.push(`${name}: ${encodeWord(value)}`);
  headers.push("MIME-Version: 1.0");

  if (mail.html === null) return [...headers, ...textPart("plain", mail.text)].join(CRLF) + CRLF;
  const boundary = `=_ce_${hexOf(mail.messageId)}`;
  return (
    [
      ...headers,
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      "",
      `--${boundary}`,
      ...textPart("plain", mail.text),
      `--${boundary}`,
      ...textPart("html", mail.html),
      `--${boundary}--`,
    ].join(CRLF) + CRLF
  );
}

/** `Mon, 16 Nov 2026 09:30:00 +0000` (RFC 5322 section 3.3, in UTC). */
export function formatDate(ms: number): string {
  const date = new Date(ms);
  const pad = (value: number) => String(value).padStart(2, "0");
  const day = DAYS[date.getUTCDay()] ?? "";
  const month = MONTHS[date.getUTCMonth()] ?? "";
  const time = `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
  return `${day}, ${pad(date.getUTCDate())} ${month} ${date.getUTCFullYear()} ${time} +0000`;
}

function formatAddress(address: MailAddress): string {
  if (address.name === null) return address.address;
  const name = PRINTABLE_ASCII.test(address.name)
    ? ATOM_TEXT.test(address.name)
      ? address.name
      : `"${address.name.replace(/(["\\])/g, "\\$1")}"`
    : encodeWord(address.name);
  return `${name} <${address.address}>`;
}

/**
 * Leaves printable ASCII as it is; anything else becomes RFC 2047 UTF-8
 * base64 words of at most 75 characters each, split between characters and
 * folded onto continuation lines (a reader joins adjacent words).
 */
function encodeWord(text: string): string {
  if (PRINTABLE_ASCII.test(text)) return text;
  const encoder = new TextEncoder();
  const words: string[] = [];
  let chunk = "";
  for (const char of text) {
    if (chunk !== "" && encoder.encode(chunk + char).length > ENCODED_WORD_BYTES) {
      words.push(chunk);
      chunk = "";
    }
    chunk += char;
  }
  if (chunk !== "") words.push(chunk);
  return words.map((word) => `=?UTF-8?B?${base64(encoder.encode(word))}?=`).join(`${CRLF} `);
}

function textPart(subtype: "plain" | "html", body: string): string[] {
  const encoded = base64(new TextEncoder().encode(body));
  const lines: string[] = [];
  for (let start = 0; start < encoded.length; start += BASE64_LINE)
    lines.push(encoded.slice(start, start + BASE64_LINE));
  return [
    `Content-Type: text/${subtype}; charset=utf-8`,
    "Content-Transfer-Encoding: base64",
    "",
    ...lines,
  ];
}

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** A short, stable hex digest (FNV-1a) of the Message-ID, for the boundary. */
function hexOf(text: string): string {
  let hash = 0x811c9dc5;
  for (const char of text) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}
