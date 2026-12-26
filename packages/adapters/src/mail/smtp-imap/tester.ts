/**
 * The SMTP and IMAP sign-in test that runs before a mailbox's credentials
 * are saved (AC-F018-3, T-023's `mailServerTesters` port, CR-041): signs in
 * to the IMAP server, then the SMTP server, each over TLS (AC-F020-1), and
 * reads and sends nothing. A refused sign-in is `refused`, a server that
 * cannot be reached securely or in time is `unreachable`; the password never
 * appears in the answer.
 *
 * `prove` (CR-139, hosted mode): shows the person can read the address they
 * connect. It sends one short check email from the address to itself, then
 * looks for its Message-ID in the IMAP inbox a few times; `found` means the
 * account reads that address's mail, `not_found` that the API falls back to
 * the code in that email, which only the address's reader can see.
 *
 * A Message-ID match alone proves nothing: the IMAP host is one the person
 * names, and a server they run can answer any search. So a match counts only
 * when the message it names carries the check email's subject, which holds
 * the code and travelled only through the SMTP host to the address's real
 * inbox (CR-144, audit finding S1).
 */
import { AppError } from "@ce/core/errors";
import type { MailServerAddress, TcpConnect } from "../contract/types.ts";
import type { ConnectionOptions } from "./connection.ts";
import { examine, uidFetch, uidSearch } from "./imap/mailbox.ts";
import { ImapSession } from "./imap/session.ts";
import { SmtpSession } from "./smtp/session.ts";

export interface MailServerTestRequest {
  readonly address: string;
  readonly username: string;
  readonly password: string;
  readonly smtp: MailServerAddress;
  readonly imap: MailServerAddress;
}

export type MailServerTestOutcome =
  | { readonly kind: "ok" }
  | { readonly kind: "refused"; readonly server: "smtp" | "imap" }
  | { readonly kind: "unreachable"; readonly server: "smtp" | "imap" };

export interface AddressProofRequest extends MailServerTestRequest {
  /** The check email's Message-ID, without angle brackets. */
  readonly messageId: string;
  /** ASCII words: the subject and the text, which carries the code. */
  readonly subject: string;
  readonly text: string;
  /** How many times the inbox is searched, and the wait before each search. */
  readonly searches: number;
  readonly searchDelayMs: number;
}

export type AddressProofOutcome =
  | { readonly kind: "found" }
  | { readonly kind: "not_found" }
  | Exclude<MailServerTestOutcome, { kind: "ok" }>;

export interface SmtpImapTester {
  test(request: MailServerTestRequest): Promise<MailServerTestOutcome>;
  prove(request: AddressProofRequest): Promise<AddressProofOutcome>;
}

/** Waits `ms`; the tests pass one that does not. */
export type Wait = (ms: number) => Promise<void>;

const realWait: Wait = (ms) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

function domainOf(address: string): string {
  return address.slice(address.lastIndexOf("@") + 1);
}

/** The check email: plain ASCII text, CRLF lines (RFC 5322). */
export function checkMessage(request: AddressProofRequest, date: Date): string {
  return [
    `From: <${request.address}>`,
    `To: <${request.address}>`,
    `Subject: ${request.subject}`,
    `Date: ${date.toUTCString()}`,
    `Message-ID: <${request.messageId}>`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=us-ascii",
    "Auto-Submitted: auto-generated",
    "",
    request.text,
    "",
  ].join("\r\n");
}

/** What a failed sign-in means for the person: wrong credentials, or a server we cannot use. */
function outcomeOf(
  error: unknown,
  server: "smtp" | "imap",
): Exclude<MailServerTestOutcome, { kind: "ok" }> {
  if (!(error instanceof AppError)) throw error;
  return error.code === "mail.unauthorized"
    ? { kind: "refused", server }
    : { kind: "unreachable", server };
}

async function sendCheck(
  connect: TcpConnect,
  options: ConnectionOptions,
  request: AddressProofRequest,
): Promise<void> {
  const smtp = await SmtpSession.open(connect, request.smtp, domainOf(request.address), options);
  try {
    await smtp.authenticate(request.username, request.password);
    await smtp.submit(
      request.address,
      { to: [request.address], cc: [] },
      checkMessage(request, new Date()),
    );
  } finally {
    await smtp.quit();
  }
}

/** Whether the message at `uid` has the check email's subject line, code and all. */
async function carriesSubject(imap: ImapSession, uid: number, subject: string): Promise<boolean> {
  const [record] = await uidFetch(imap, String(uid), true);
  if (record === undefined || record.raw === null) return false;
  const text = new TextDecoder().decode(record.raw);
  return text.includes(`Subject: ${subject}\r\n`) || text.includes(`Subject: ${subject}\n`);
}

async function findCheck(
  connect: TcpConnect,
  options: ConnectionOptions,
  request: AddressProofRequest,
  wait: Wait,
): Promise<boolean> {
  const imap = await ImapSession.open(connect, request.imap, options);
  try {
    await imap.login(request.username, request.password);
    for (let search = 0; search < request.searches; search += 1) {
      await wait(request.searchDelayMs);
      await examine(imap, "INBOX");
      const found = await uidSearch(imap, [
        "HEADER Message-ID ",
        { value: `<${request.messageId}>` },
      ]);
      const newest = found.at(-1);
      if (newest !== undefined && (await carriesSubject(imap, newest, request.subject)))
        return true;
    }
    return false;
  } finally {
    await imap.logout();
  }
}

export function smtpImapTester(
  connect: TcpConnect,
  options: ConnectionOptions = {},
  wait: Wait = realWait,
): SmtpImapTester {
  return {
    async prove(request) {
      try {
        await sendCheck(connect, options, request);
      } catch (error) {
        return outcomeOf(error, "smtp");
      }
      try {
        return (await findCheck(connect, options, request, wait))
          ? { kind: "found" }
          : { kind: "not_found" };
      } catch (error) {
        return outcomeOf(error, "imap");
      }
    },
    async test(request) {
      try {
        const imap = await ImapSession.open(connect, request.imap, options);
        try {
          await imap.login(request.username, request.password);
        } finally {
          await imap.logout();
        }
      } catch (error) {
        return outcomeOf(error, "imap");
      }
      try {
        const smtp = await SmtpSession.open(
          connect,
          request.smtp,
          domainOf(request.address),
          options,
        );
        try {
          await smtp.authenticate(request.username, request.password);
        } finally {
          await smtp.quit();
        }
      } catch (error) {
        return outcomeOf(error, "smtp");
      }
      return { kind: "ok" };
    },
  };
}
