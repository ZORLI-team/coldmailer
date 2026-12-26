/**
 * Small helpers the MIME fixtures share: RFC 5322 dates, addresses, header
 * lines, quoted-printable and base64 bodies, and Message-IDs in the shapes
 * real mail clients use. Lines end in CRLF, as on the wire.
 */
import { MINUTES_PER_HOUR, MS_PER_MINUTE } from "@ce/core/time";

export const CRLF = "\r\n";

export interface MimeParty {
  readonly name: string;
  readonly address: string;
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function two(value: number): string {
  return String(value).padStart(2, "0");
}

/** An RFC 5322 date in the given UTC offset (minutes), as mail clients write it. */
export function rfc5322Date(at: number, offsetMinutes = 0): string {
  const local = new Date(at + offsetMinutes * MS_PER_MINUTE);
  const sign = offsetMinutes < 0 ? "-" : "+";
  const offset = Math.abs(offsetMinutes);
  const zone = `${sign}${two(Math.floor(offset / MINUTES_PER_HOUR))}${two(offset % MINUTES_PER_HOUR)}`;
  return (
    `${DAYS[local.getUTCDay()] ?? ""}, ${String(local.getUTCDate())} ` +
    `${MONTHS[local.getUTCMonth()] ?? ""} ${String(local.getUTCFullYear())} ` +
    `${two(local.getUTCHours())}:${two(local.getUTCMinutes())}:${two(local.getUTCSeconds())} ${zone}`
  );
}

/** `"Name" <address>`, quoting the name when it needs it. */
export function party(person: MimeParty): string {
  const name = /^[A-Za-z0-9 ]+$/.test(person.name) ? person.name : `"${person.name}"`;
  return `${name} <${person.address}>`;
}

export function parties(people: readonly MimeParty[]): string {
  return people.map(party).join(", ");
}

/** 32 letters, so that every one is as likely: a byte holds a whole number of them. */
const TOKEN_LETTERS = "abcdefghijklmnopqrstuvwxyz012345";

/** A random token for Message-IDs and boundaries. */
export function token(length = 24): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return [...bytes].map((byte) => TOKEN_LETTERS.charAt(byte & (TOKEN_LETTERS.length - 1))).join("");
}

/** The domain of an address. */
export function domainOf(address: string): string {
  return address.slice(address.lastIndexOf("@") + 1);
}

/** Header lines, skipping the ones without a value. */
export function headerBlock(headers: readonly (readonly [string, string | null])[]): string {
  return headers
    .filter((header): header is readonly [string, string] => header[1] !== null)
    .map(([name, value]) => `${name}: ${value}`)
    .join(CRLF);
}

/** The message: headers, a blank line, the body. */
export function message(
  headers: readonly (readonly [string, string | null])[],
  body: readonly string[],
): string {
  return `${headerBlock(headers)}${CRLF}${CRLF}${body.join(CRLF)}${CRLF}`;
}

/** RFC 2047 encoded word (Q encoding) for a header value that is not plain ASCII. */
export function encodedWord(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const encoded = [...bytes]
    .map((byte) => {
      const char = String.fromCharCode(byte);
      if (char === " ") return "_";
      return /[A-Za-z0-9]/.test(char)
        ? char
        : `=${byte.toString(16).toUpperCase().padStart(2, "0")}`;
    })
    .join("");
  return `=?UTF-8?Q?${encoded}?=`;
}

const QP_LINE = 76;

/** Quoted-printable (RFC 2045) with soft line breaks. */
export function quotedPrintable(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => {
      const bytes = new TextEncoder().encode(line);
      let encoded = "";
      for (const byte of bytes) {
        const char = String.fromCharCode(byte);
        encoded +=
          byte === 0x3d || byte > 0x7e
            ? `=${byte.toString(16).toUpperCase().padStart(2, "0")}`
            : char;
      }
      const chunks: string[] = [];
      while (encoded.length > QP_LINE - 1) {
        let cut = QP_LINE - 1;
        // Never split an =XX escape.
        const escape = encoded.lastIndexOf("=", cut);
        if (escape > cut - 3) cut = escape;
        chunks.push(`${encoded.slice(0, cut)}=`);
        encoded = encoded.slice(cut);
      }
      chunks.push(encoded);
      return chunks.join(CRLF);
    })
    .join(CRLF);
}

const BASE64_LINE = 76;

/** Base64 in lines of 76 characters. */
export function base64Lines(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const encoded = btoa(binary);
  const lines: string[] = [];
  for (let at = 0; at < encoded.length; at += BASE64_LINE)
    lines.push(encoded.slice(at, at + BASE64_LINE));
  return lines.join(CRLF);
}

/** Quotes text below an attribution line, as replies do. */
export function quoted(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => (line === "" ? ">" : `> ${line}`))
    .join(CRLF);
}
