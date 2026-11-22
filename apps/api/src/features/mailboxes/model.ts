/**
 * The shapes mailbox connection shares: who may see a mailbox, how addresses
 * are compared, and where its password lives in the vault. OAuth tokens live
 * where the coordinator reads them (`mailboxTokenNames`, T-022).
 */
import type { Id } from "@ce/core/ids";
import type { MailboxProvider } from "@ce/db";

/** `personal`: a private mailbox, its content its owner's alone; `shared`: every member's. */
export type Visibility = "personal" | "shared";
export const VISIBILITIES = Object.freeze(["personal", "shared"] as const);

export const MAILBOX_RESOURCE = "mailbox";

export type { MailboxProvider };

/** Addresses are stored and compared in lower case, without surrounding space. */
export function normalizeAddress(address: string): string {
  return address.trim().toLowerCase();
}

/** The vault entry of an SMTP and IMAP mailbox's password. */
export function passwordNameOf(mailboxId: Id<"mbx">): string {
  return `mailbox.${mailboxId.toLowerCase()}.password`;
}

/** Who acts, for the audit log and the events. */
export interface Actor {
  readonly workspaceId: Id<"ws">;
  /** The BuildBase user id. */
  readonly userId: string;
  readonly correlationId: Id<"cor">;
}
