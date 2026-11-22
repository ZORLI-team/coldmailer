/**
 * The SMTP and IMAP sign-in test that runs before a mailbox's credentials
 * are saved (AC-F018-3, T-023's `mailServerTesters` port, CR-041): signs in
 * to the IMAP server, then the SMTP server, each over TLS (AC-F020-1), and
 * reads and sends nothing. A refused sign-in is `refused`, a server that
 * cannot be reached securely or in time is `unreachable`; the password never
 * appears in the answer.
 */
import { AppError } from "@ce/core/errors";
import type { MailServerAddress, TcpConnect } from "../contract/types.ts";
import type { ConnectionOptions } from "./connection.ts";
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

export interface SmtpImapTester {
  test(request: MailServerTestRequest): Promise<MailServerTestOutcome>;
}

/** What a failed sign-in means for the person: wrong credentials, or a server we cannot use. */
function outcomeOf(error: unknown, server: "smtp" | "imap"): MailServerTestOutcome {
  if (!(error instanceof AppError)) throw error;
  return error.code === "mail.unauthorized"
    ? { kind: "refused", server }
    : { kind: "unreachable", server };
}

export function smtpImapTester(
  connect: TcpConnect,
  options: ConnectionOptions = {},
): SmtpImapTester {
  return {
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
        const domain = request.address.slice(request.address.lastIndexOf("@") + 1);
        const smtp = await SmtpSession.open(connect, request.smtp, domain, options);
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
