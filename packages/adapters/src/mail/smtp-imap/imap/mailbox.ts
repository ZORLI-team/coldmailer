/**
 * The IMAP operations the adapter uses, over one signed-in session: finding
 * the Sent and Junk folders (SPECIAL-USE `\Sent` and `\Junk`, else a usual
 * name), a folder's
 * UIDVALIDITY and UIDNEXT (EXAMINE: read-only, nothing is marked), UID
 * SEARCH, UID FETCH without setting `\Seen` (BODY.PEEK), and APPEND with its
 * APPENDUID. Every answer is checked before it is used (CL-CODE-04).
 */
import { AppError } from "@ce/core/errors";
import { MAIL_ERRORS } from "../../contract/errors.ts";
import type { ImapSession } from "./session.ts";
import { bytesOf, numberOf, parseInternalDate, textOf, type ImapToken } from "./syntax.ts";

/** Names mail apps give the Sent folder, for servers without SPECIAL-USE; compared without case. */
const SENT_NAMES = [
  "sent",
  "sent items",
  "sent messages",
  "sent mail",
  "inbox.sent",
  "inbox/sent",
  "[gmail]/sent mail",
];

export interface FolderState {
  readonly uidValidity: number;
  /** The UID the next message will get; null when the server does not say. */
  readonly uidNext: number | null;
}

export interface FetchedRecord {
  readonly uid: number;
  readonly internalDate: number;
  /** The message's bytes as the server counts them; 0 when it did not say. */
  readonly size: number;
  readonly raw: Uint8Array | null;
}

function badResponse(reason: string): AppError {
  return new AppError(MAIL_ERRORS.badResponse, { details: { reason } });
}

function word(token: ImapToken | undefined): string {
  return token?.t === "atom" ? token.v.toUpperCase() : "";
}

/** Names mail apps give the Junk folder, for servers without SPECIAL-USE; compared without case. */
const JUNK_NAMES = [
  "junk",
  "junk e-mail",
  "junk email",
  "spam",
  "bulk mail",
  "inbox.junk",
  "inbox/junk",
  "inbox.spam",
  "inbox/spam",
  "[gmail]/spam",
];

/** The account's Sent and Junk folders; null for one it does not have. */
export interface ImapFolders {
  readonly sent: string | null;
  readonly junk: string | null;
}

function folderNamed(
  folders: readonly { name: string; attributes: string[] }[],
  attribute: string,
  names: readonly string[],
): string | null {
  const special = folders.find((folder) => folder.attributes.includes(attribute));
  if (special) return special.name;
  for (const wanted of names) {
    const named = folders.find((folder) => folder.name.toLowerCase() === wanted);
    if (named) return named.name;
  }
  return null;
}

export async function findFolders(session: ImapSession): Promise<ImapFolders> {
  const answer = await session.expectOk(['LIST "" "*"'], "list");
  const folders: { name: string; attributes: string[] }[] = [];
  for (const tokens of answer.untagged) {
    if (word(tokens[0]) !== "LIST") continue;
    const attributes = tokens[1]?.t === "list" ? tokens[1].v.map((t) => word(t)) : [];
    const name = textOf(tokens[3]);
    if (name !== null) folders.push({ name, attributes });
  }
  return {
    sent: folderNamed(folders, "\\SENT", SENT_NAMES),
    junk: folderNamed(folders, "\\JUNK", JUNK_NAMES),
  };
}

/** Opens the folder read-only and answers its UIDVALIDITY and UIDNEXT. */
export async function examine(session: ImapSession, folder: string): Promise<FolderState> {
  const answer = await session.expectOk(["EXAMINE ", { value: folder }], "examine");
  let uidValidity: number | null = null;
  let uidNext: number | null = null;
  for (const tokens of answer.untagged) {
    if (word(tokens[0]) !== "OK") continue;
    const code = /^\[(UIDVALIDITY|UIDNEXT) (\d+)\]$/i.exec(textOf(tokens[1]) ?? "");
    if (code?.[1]?.toUpperCase() === "UIDVALIDITY") uidValidity = Number(code[2]);
    if (code?.[1]?.toUpperCase() === "UIDNEXT") uidNext = Number(code[2]);
  }
  if (uidValidity === null) throw badResponse("no_uidvalidity");
  return { uidValidity, uidNext };
}

/** The UIDs a UID SEARCH answers, in ascending order. */
export async function uidSearch(
  session: ImapSession,
  criteria: Parameters<ImapSession["command"]>[0],
): Promise<number[]> {
  const answer = await session.expectOk(["UID SEARCH ", ...criteria], "search");
  const uids = new Set<number>();
  for (const tokens of answer.untagged) {
    if (word(tokens[0]) !== "SEARCH") continue;
    for (const token of tokens.slice(1)) {
      const uid = numberOf(token);
      if (uid === null) throw badResponse("search_result");
      uids.add(uid);
    }
  }
  return [...uids].sort((a, b) => a - b);
}

/**
 * UIDs above `after`, oldest first. RFC 3501 makes `n:*` match the highest
 * UID even when it is below `n`, so the answer is filtered (CR-042).
 */
export async function uidsAbove(
  session: ImapSession,
  after: number,
  state: FolderState,
): Promise<number[]> {
  if (state.uidNext !== null && state.uidNext <= after + 1) return [];
  const found = await uidSearch(session, [`UID ${String(after + 1)}:*`]);
  return found.filter((uid) => uid > after);
}

/** The highest UID in the folder now: UIDNEXT less one, or the last message's. */
export async function lastUid(session: ImapSession, state: FolderState): Promise<number> {
  if (state.uidNext !== null) return state.uidNext - 1;
  const all = await uidSearch(session, ["ALL"]);
  return all.at(-1) ?? 0;
}

function fetchRecord(tokens: ImapToken[], withBody: boolean): FetchedRecord {
  const items = tokens[2]?.t === "list" ? tokens[2].v : [];
  let uid: number | null = null;
  let internalDate: number | null = null;
  let size = 0;
  let raw: Uint8Array | null = null;
  for (let i = 0; i + 1 < items.length; i += 2) {
    const name = word(items[i]);
    const value = items[i + 1];
    if (name === "UID") uid = numberOf(value);
    else if (name === "INTERNALDATE") internalDate = parseInternalDate(textOf(value) ?? "");
    else if (name === "RFC822.SIZE") size = numberOf(value) ?? 0;
    else if (name === "BODY[]" || name === "RFC822") raw = bytesOf(value);
  }
  if (uid === null || internalDate === null || (withBody && raw === null))
    throw badResponse("fetch_result");
  return { uid, internalDate, size, raw };
}

/** UID FETCH of the given UIDs: their dates, and their raw bytes when `withBody`, else their sizes. */
export async function uidFetch(
  session: ImapSession,
  set: string,
  withBody: boolean,
): Promise<FetchedRecord[]> {
  const items = withBody ? "(UID INTERNALDATE BODY.PEEK[])" : "(UID INTERNALDATE RFC822.SIZE)";
  const answer = await session.expectOk([`UID FETCH ${set} ${items}`], "fetch");
  const records = new Map<number, FetchedRecord>();
  for (const tokens of answer.untagged) {
    if (word(tokens[1]) !== "FETCH") continue;
    const record = fetchRecord(tokens, withBody);
    records.set(record.uid, record);
  }
  return [...records.values()].sort((a, b) => a.uid - b.uid);
}

/** APPENDs a message, marked read; answers where it landed when the server says (UIDPLUS). */
export async function append(
  session: ImapSession,
  folder: string,
  raw: Uint8Array,
): Promise<{ uidValidity: number; uid: number } | null> {
  const answer = await session.expectOk(
    ["APPEND ", { value: folder }, " (\\Seen) ", { value: raw }],
    "append",
  );
  const code = /^APPENDUID (\d+) (\d+)$/.exec(answer.code ?? "");
  return code ? { uidValidity: Number(code[1]), uid: Number(code[2]) } : null;
}
