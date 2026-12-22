/**
 * The recipient allowlist (CR-139): a server that must never mail real
 * people, such as staging, sets SEND_RECIPIENT_ALLOWLIST to a comma-separated
 * list of addresses (`qa@example.com`) and domains (`@example.com`, which
 * also covers its subdomains). While it is set, a message to anyone else is
 * blocked as `recipient_not_allowed` before any other check. Unset or blank,
 * nothing is limited; set to something that names no one (such as `,`), no
 * one is mailed, so a slip in the value never opens the server (CR-153).
 */
import { AppError } from "@ce/core/errors";
import { SEND_ERRORS } from "./errors.ts";

/** The allowlist's entries in lower case, or null when the variable is unset or blank. */
export function parseAllowlist(value: string | undefined): readonly string[] | null {
  if (value === undefined || value.trim() === "") return null;
  const entries = value
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length > 0);
  return Object.freeze(entries);
}

function allowed(address: string, entries: readonly string[]): boolean {
  const lower = address.trim().toLowerCase();
  const domain = lower.slice(lower.lastIndexOf("@") + 1);
  return entries.some((entry) =>
    entry.startsWith("@")
      ? domain === entry.slice(1) || domain.endsWith(`.${entry.slice(1)}`)
      : lower === entry,
  );
}

/** Throws `send.recipient_not_allowed` naming how many recipients the allowlist leaves out. */
export function assertRecipientsAllowed(
  entries: readonly string[] | null,
  recipients: readonly { address: string }[],
): void {
  if (entries === null) return;
  const refused = recipients.filter((recipient) => !allowed(recipient.address, entries));
  if (refused.length > 0)
    throw new AppError(SEND_ERRORS.recipientNotAllowed, {
      details: { recipients: refused.length },
    });
}
