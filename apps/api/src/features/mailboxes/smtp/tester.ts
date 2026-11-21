/**
 * Testing SMTP and IMAP credentials before they are saved (AC-F018-3): the
 * SMTP and IMAP adapter (T-026) opens both servers over TLS from
 * `packages/adapters`, where outside calls belong (docs/ARCHITECTURE.md),
 * and registers its tester with `mailServerTesters.define(tester)`. Until one
 * is registered, connecting with SMTP and IMAP answers 503
 * `mailbox.provider_unavailable`, so nothing untested is ever saved.
 *
 * Ports are checked before the tester is asked: SMTP_PORTS (465 with TLS,
 * 587 with STARTTLS) and IMAP_PORTS (993 with TLS).
 */
import { z } from "zod";

export interface MailServer {
  readonly host: string;
  readonly port: number;
  /** `tls` from the first byte (465, 993) or `starttls` (587). */
  readonly security: "tls" | "starttls";
}

export interface CredentialTestRequest {
  readonly address: string;
  readonly username: string;
  readonly password: string;
  readonly smtp: MailServer;
  readonly imap: MailServer;
}

const server = z.enum(["smtp", "imap"]);

export const credentialTestOutcomeSchema = z.discriminatedUnion("kind", [
  /** Both servers accepted the sign-in. */
  z.strictObject({ kind: z.literal("ok") }),
  /** The server refused the username and password. */
  z.strictObject({ kind: z.literal("refused"), server }),
  /** No TLS connection could be made to the server. */
  z.strictObject({ kind: z.literal("unreachable"), server }),
]);
export type CredentialTestOutcome = z.infer<typeof credentialTestOutcomeSchema>;

export interface MailServerTester {
  test(request: CredentialTestRequest): Promise<CredentialTestOutcome>;
}

export interface MailServerTesters {
  /** Registers the tester; answers a function that removes it again. */
  define(tester: MailServerTester): () => void;
  get(): MailServerTester | null;
}

export function createMailServerTesters(): MailServerTesters {
  let current: MailServerTester | null = null;
  return Object.freeze({
    define(tester: MailServerTester) {
      current = tester;
      return () => {
        if (current === tester) current = null;
      };
    },
    get: () => current,
  });
}

/** The tester SMTP and IMAP connections use. The SMTP and IMAP adapter adds it. */
export const mailServerTesters = createMailServerTesters();
