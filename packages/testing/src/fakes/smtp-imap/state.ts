/**
 * The fake mail host's accounts: a password, and IMAP folders whose
 * messages carry UIDs under a UIDVALIDITY. Mail submitted over SMTP is
 * recorded and, for local recipients, delivered to their INBOX; nothing is
 * copied to Sent unless the client APPENDs it (AC-F020-3).
 */
import type { MailHeaders } from "../gmail/headers.ts";
import { readHeaders } from "../gmail/headers.ts";

export interface ImapMessage {
  uid: number;
  readonly flags: Set<string>;
  readonly internalDate: number;
  readonly raw: Uint8Array;
  readonly headers: MailHeaders;
}

export interface ImapFolder {
  readonly name: string;
  /** `\Sent` for the Sent folder, `\Junk` for Junk (RFC 6154). */
  readonly specialUse: string | null;
  uidValidity: number;
  uidNext: number;
  readonly messages: ImapMessage[];
}

export interface MailAccount {
  readonly address: string;
  readonly username: string;
  password: string;
  readonly folders: ImapFolder[];
}

export interface Submission {
  readonly from: string;
  readonly recipients: string[];
  readonly raw: Uint8Array;
}

export interface MailHostState {
  readonly accounts: Map<string, MailAccount>;
  readonly submissions: Submission[];
  nextUidValidity: number;
}

/** UIDVALIDITY values look like timestamps on most servers; the fake starts here. */
const FIRST_UID_VALIDITY = 1_700_000_000;

export function emptyMailHost(): MailHostState {
  return { accounts: new Map(), submissions: [], nextUidValidity: FIRST_UID_VALIDITY };
}

function newFolder(state: MailHostState, name: string, specialUse: string | null): ImapFolder {
  state.nextUidValidity += 1;
  return { name, specialUse, uidValidity: state.nextUidValidity, uidNext: 1, messages: [] };
}

export function addMailAccount(
  state: MailHostState,
  input: { address: string; password: string; username?: string },
): MailAccount {
  const address = input.address.toLowerCase();
  const account: MailAccount = {
    address,
    username: input.username ?? address,
    password: input.password,
    folders: [
      newFolder(state, "INBOX", null),
      newFolder(state, "Sent", "\\Sent"),
      newFolder(state, "Junk", "\\Junk"),
    ],
  };
  state.accounts.set(address, account);
  return account;
}

export function accountByUsername(state: MailHostState, username: string): MailAccount | null {
  for (const account of state.accounts.values()) if (account.username === username) return account;
  return null;
}

/** INBOX is case-insensitive (RFC 3501); other names match exactly. */
export function findFolder(account: MailAccount, name: string): ImapFolder | null {
  const wanted = name.toUpperCase() === "INBOX" ? "INBOX" : name;
  return account.folders.find((folder) => folder.name === wanted) ?? null;
}

export async function appendMessage(
  folder: ImapFolder,
  raw: Uint8Array,
  at: number,
  flags: readonly string[] = [],
): Promise<ImapMessage> {
  const message: ImapMessage = {
    uid: folder.uidNext,
    flags: new Set(flags),
    internalDate: at,
    raw,
    headers: await readHeaders(raw),
  };
  folder.uidNext += 1;
  folder.messages.push(message);
  return message;
}

/** A new UIDVALIDITY with every UID renumbered, as after a server rebuild (AC-F020-2). */
export function resetUidValidity(state: MailHostState, folder: ImapFolder): void {
  state.nextUidValidity += 1;
  folder.uidValidity = state.nextUidValidity;
  folder.messages.forEach((message, index) => (message.uid = index + 1));
  folder.uidNext = folder.messages.length + 1;
}
