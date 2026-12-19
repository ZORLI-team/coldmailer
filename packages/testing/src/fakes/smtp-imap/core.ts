/** What the fake SMTP and IMAP sessions share. */
import type { Clock } from "../../clock/index.ts";
import type { MailHostState } from "./state.ts";

export type MailServerKind = "smtp" | "imap";

/**
 * How the next session or command fails:
 * - `auth`: the sign-in is refused (SMTP 535, IMAP NO [AUTHENTICATIONFAILED]);
 * - `unavailable`: the next connection is turned away (SMTP 421, IMAP BYE);
 * - `rate_limited`: SMTP answers 450 to MAIL FROM, IMAP NO [LIMIT] to the next command;
 * - `reject_recipient`: SMTP answers 550 to the next RCPT TO;
 * - `misfile`: SMTP accepts the next message but files it nowhere the
 *   recipient's INBOX shows (a host filter or a relay elsewhere).
 */
export type FakeMailFailure =
  "auth" | "unavailable" | "rate_limited" | "reject_recipient" | "misfile";

export interface MailHostCore {
  readonly state: MailHostState;
  readonly clock: Clock;
  readonly smtpHost: string;
  readonly imapHost: string;
  readonly failures: { server: MailServerKind; kind: FakeMailFailure }[];
  /** Plaintext connections, and credentials or mail offered before TLS. */
  insecure: number;
}

/** Takes the first scripted failure of `kind` for `server`, if any. */
export function takeMailFailure(
  core: MailHostCore,
  server: MailServerKind,
  kind: FakeMailFailure,
): boolean {
  const index = core.failures.findIndex((entry) => entry.server === server && entry.kind === kind);
  if (index < 0) return false;
  core.failures.splice(index, 1);
  return true;
}

/** Decodes a SASL PLAIN response (`authzid \0 authcid \0 password`). */
export function decodePlain(base64: string): { username: string; password: string } | null {
  try {
    const parts = atob(base64).split("\0");
    if (parts.length !== 3) return null;
    return { username: parts[1] ?? "", password: parts[2] ?? "" };
  } catch {
    return null;
  }
}
