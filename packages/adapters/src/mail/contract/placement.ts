/**
 * Where a message the mailbox received sits (CR-252), asked by its
 * Message-ID: what a placement test reads in a mailbox it wrote to. Only the
 * message's place is read, never its text, and nothing is marked or moved.
 *
 * - `inbox`: the inbox, in Gmail its Primary tab;
 * - `tab`: Gmail's inbox, under another tab such as Promotions. IMAP does not
 *   say which tab, so a Gmail account read over IMAP answers `inbox`;
 * - `spam`: the spam or junk folder;
 * - `elsewhere`: it arrived, but was archived, filtered or deleted (Gmail
 *   only; over IMAP such a message is not found).
 */
import type { MailboxAdapter } from "./types.ts";

export const MAIL_PLACES = Object.freeze(["inbox", "tab", "spam", "elsewhere"] as const);
export type MailPlace = (typeof MAIL_PLACES)[number];

export interface MailPlaceFinder {
  /** Where the message is, or null when the mailbox does not hold it (yet). */
  placeOf(messageId: string): Promise<MailPlace | null>;
}

/** Whether the adapter can say where a message landed. */
export function findsPlaces(adapter: MailboxAdapter): adapter is MailboxAdapter & MailPlaceFinder {
  return "placeOf" in adapter && typeof adapter.placeOf === "function";
}
