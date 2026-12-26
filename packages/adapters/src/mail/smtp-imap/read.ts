/**
 * Reading an IMAP mailbox (AC-F020-2): the position now (no history is
 * read), what arrived above the last seen UID in the inbox, the Sent folder
 * and the Junk folder (oldest first, at most `limit`, without marking
 * anything read), and, after a UIDVALIDITY change, a re-read of the given
 * outreach threads by their Message-IDs with a fresh position. Junk counts
 * as received mail (CR-139): a reply filed as spam before the sync read it
 * is still a reply. A message larger than IMAP_LITERAL_MAX_BYTES is passed
 * over, never asked for, so it cannot stop the reading for good (CR-221).
 */
import { IMAP_ANSWER_MAX_BYTES, IMAP_LITERAL_MAX_BYTES } from "@ce/core/constants";
import type {
  ChangeBatch,
  FetchedMail,
  MailFolder,
  ResyncResult,
  ThreadLocator,
} from "../contract/types.ts";
import { decodeCursor, encodeCursor, type FolderPosition, type ImapCursor } from "./cursor.ts";
import {
  examine,
  lastUid,
  uidFetch,
  uidsAbove,
  uidSearch,
  type FetchedRecord,
  type FolderState,
  type ImapFolders,
} from "./imap/mailbox.ts";
import type { ImapSession } from "./imap/session.ts";
import { uidSet } from "./imap/syntax.ts";

export const INBOX = "INBOX";

/** The folders read, in order: the inbox first on a tie. */
const LANES = ["inbox", "sent", "junk"] as const;
type Lane = (typeof LANES)[number];

const FOLDER_OF: Readonly<Record<Lane, MailFolder>> = {
  inbox: "inbox",
  sent: "sent",
  junk: "inbox",
};

interface Candidate {
  readonly lane: Lane;
  readonly uid: number;
  readonly internalDate: number;
}

const isReadable = ({ size }: FetchedRecord): boolean => size <= IMAP_LITERAL_MAX_BYTES;

/** Tracks the selected folder so each is EXAMINEd once per pass. */
function folderReader(session: ImapSession, folders: ImapFolders) {
  let selected: string | null = null;
  const states = new Map<string, FolderState>();
  const nameOf = (lane: Lane) => (lane === "inbox" ? INBOX : folders[lane]);
  return {
    async select(lane: Lane): Promise<FolderState | null> {
      const name = nameOf(lane);
      if (name === null) return null;
      const known = states.get(name);
      if (selected === name && known) return known;
      const state = await examine(session, name);
      selected = name;
      states.set(name, state);
      return state;
    },
    /** The inbox, which every account has. */
    async inbox(): Promise<FolderState> {
      return (await this.select("inbox")) ?? examine(session, INBOX);
    },
    /** The dates and sizes of the messages. */
    async dated(lane: Lane, uids: readonly number[]) {
      if (uids.length === 0) return [];
      await this.select(lane);
      return uidFetch(session, uidSet(uids), false);
    },
    /** The messages themselves, without those too large to read. */
    async fetch(lane: Lane, uids: readonly number[]) {
      const readable = (await this.dated(lane, uids)).filter(isReadable);
      if (readable.length === 0) return [];
      return uidFetch(session, uidSet(readable.map(({ uid }) => uid)), true);
    },
  };
}

function toMail(lane: Lane, uidValidity: number, record: FetchedRecord): FetchedMail[] {
  if (record.raw === null) return [];
  return [
    {
      providerMessageId: `${lane}:${String(uidValidity)}:${String(record.uid)}`,
      providerThreadId: null,
      folder: FOLDER_OF[lane],
      receivedAt: new Date(record.internalDate).toISOString(),
      raw: record.raw,
    },
  ];
}

/** Merges the folders' candidates by date, earlier lanes first on a tie; each stays in UID order. */
function mergeByDate(lists: readonly Candidate[][], limit: number): Candidate[] {
  const merged: Candidate[] = [];
  const next = lists.map(() => 0);
  while (merged.length < limit) {
    let best: number | null = null;
    for (const [index, list] of lists.entries()) {
      const candidate = list[next[index] ?? 0];
      const current = best === null ? undefined : lists[best]?.[next[best] ?? 0];
      if (candidate && (!current || candidate.internalDate < current.internalDate)) best = index;
    }
    if (best === null) break;
    const chosen = lists[best]?.[next[best] ?? 0];
    if (chosen) merged.push(chosen);
    next[best] = (next[best] ?? 0) + 1;
  }
  return merged;
}

async function positionOf(session: ImapSession, state: FolderState): Promise<FolderPosition> {
  return { uidValidity: state.uidValidity, lastUid: await lastUid(session, state) };
}

/** The mailbox as it is now, as a cursor. */
export async function currentCursor(session: ImapSession, folders: ImapFolders): Promise<string> {
  const reader = folderReader(session, folders);
  const position = async (lane: Lane): Promise<FolderPosition | null> => {
    const state = await reader.select(lane);
    return state && (await positionOf(session, state));
  };
  const inbox = await positionOf(session, await reader.inbox());
  return encodeCursor({ inbox, sent: await position("sent"), junk: await position("junk") });
}

interface LaneRead {
  /** Where the folder stands before this read; null when the account has no such folder. */
  readonly position: FolderPosition | null;
  readonly uids: number[];
}

/** One folder's new UIDs; a folder created since (or never read) starts from now. */
async function laneRead(
  session: ImapSession,
  state: FolderState | null,
  stored: FolderPosition | null | undefined,
): Promise<LaneRead | "expired"> {
  if (state === null) return { position: stored ?? null, uids: [] };
  if (stored === null || stored === undefined)
    return { position: await positionOf(session, state), uids: [] };
  if (state.uidValidity !== stored.uidValidity) return "expired";
  return { position: stored, uids: await uidsAbove(session, stored.lastUid, state) };
}

export async function readChangesFrom(
  session: ImapSession,
  folders: ImapFolders,
  text: string,
  limit: number,
): Promise<ChangeBatch> {
  const cursor = decodeCursor(text);
  if (cursor === null) return { kind: "expired" };
  const reader = folderReader(session, folders);
  const reads: Partial<Record<Lane, LaneRead>> = {};
  for (const lane of LANES) {
    const state = lane === "inbox" ? await reader.inbox() : await reader.select(lane);
    const read = await laneRead(session, state, cursor[lane]);
    if (read === "expired") return { kind: "expired" };
    reads[lane] = read;
  }
  const uidsOf = (lane: Lane) => reads[lane]?.uids ?? [];
  const busy = LANES.filter((lane) => uidsOf(lane).length > 0).length;

  const pick = async (lane: Lane): Promise<Candidate[]> => {
    const wanted = uidsOf(lane).slice(0, limit);
    if (busy < 2) return wanted.map((uid) => ({ lane, uid, internalDate: 0 }));
    const dated = await reader.dated(lane, wanted);
    return dated.map((record) => ({ lane, uid: record.uid, internalDate: record.internalDate }));
  };
  const lists: Candidate[][] = [];
  for (const lane of LANES) lists.push(await pick(lane));
  const chosen = mergeByDate(lists, limit);

  const messages: FetchedMail[] = [];
  const fetched = new Map<string, FetchedMail>();
  for (const lane of LANES) {
    const uids = chosen.filter((entry) => entry.lane === lane).map((entry) => entry.uid);
    const validity = reads[lane]?.position?.uidValidity ?? 0;
    for (const record of await reader.fetch(lane, uids))
      for (const mail of toMail(lane, validity, record))
        fetched.set(`${lane}:${String(record.uid)}`, mail);
  }
  for (const entry of chosen) {
    const mail = fetched.get(`${entry.lane}:${String(entry.uid)}`);
    if (mail) messages.push(mail);
  }
  const moved = (lane: Lane): FolderPosition | null => {
    const position = reads[lane]?.position ?? null;
    if (position === null) return null;
    const uids = chosen.filter((entry) => entry.lane === lane).map((entry) => entry.uid);
    return { ...position, lastUid: Math.max(position.lastUid, ...uids) };
  };
  const inbox = moved("inbox");
  if (inbox === null) return { kind: "expired" };
  const next: ImapCursor = { inbox, sent: moved("sent"), junk: moved("junk") };
  const waiting = LANES.reduce((total, lane) => total + uidsOf(lane).length, 0);
  return {
    kind: "changes",
    messages,
    cursor: encodeCursor(next),
    more: waiting > chosen.length,
  };
}

/** The search for one known message and the messages that answer or reference it. */
function threadSearch(messageId: string) {
  return [
    "OR OR HEADER Message-ID ",
    { value: messageId },
    " HEADER In-Reply-To ",
    { value: messageId },
    " HEADER References ",
    { value: messageId },
  ];
}

/** `records` in groups that each stay within one answer. */
function answersOf(records: readonly FetchedRecord[]): FetchedRecord[][] {
  const groups: FetchedRecord[][] = [];
  let bytes = 0;
  for (const record of records) {
    const group = groups.at(-1);
    if (group === undefined || bytes + record.size > IMAP_LITERAL_MAX_BYTES) {
      groups.push([record]);
      bytes = record.size;
    } else {
      group.push(record);
      bytes += record.size;
    }
  }
  return groups;
}

/**
 * Re-reads the given threads in the inbox, Sent and Junk, up to the fresh
 * position it answers. The newest messages are read first, a part at a time,
 * and at most IMAP_ANSWER_MAX_BYTES together, so threads full of attachments
 * cannot fail the re-read every time (CR-221).
 */
export async function resyncThreads(
  session: ImapSession,
  folders: ImapFolders,
  threads: readonly ThreadLocator[],
): Promise<ResyncResult> {
  const reader = folderReader(session, folders);
  const ids = [...new Set(threads.flatMap((thread) => thread.messageIds))];
  const positions: Partial<Record<Lane, FolderPosition>> = {};
  const found: { mail: FetchedMail; date: number }[] = [];
  const wanted: { lane: Lane; uidValidity: number; record: FetchedRecord }[] = [];
  for (const lane of LANES) {
    const state = lane === "inbox" ? await reader.inbox() : await reader.select(lane);
    if (state === null) continue;
    const position = await positionOf(session, state);
    positions[lane] = position;
    const uids = new Set<number>();
    for (const id of ids)
      for (const uid of await uidSearch(session, threadSearch(id)))
        if (uid <= position.lastUid) uids.add(uid);
    for (const record of await reader.dated(lane, [...uids]))
      if (isReadable(record)) wanted.push({ lane, uidValidity: state.uidValidity, record });
  }
  wanted.sort((a, b) => b.record.internalDate - a.record.internalDate);
  let bytes = 0;
  const fitting = wanted.filter(({ record }) => (bytes += record.size) <= IMAP_ANSWER_MAX_BYTES);
  for (const lane of LANES) {
    const mine = fitting.filter((entry) => entry.lane === lane);
    for (const group of answersOf(mine.map(({ record }) => record)))
      for (const record of await reader.fetch(
        lane,
        group.map(({ uid }) => uid),
      ))
        for (const mail of toMail(lane, mine[0]?.uidValidity ?? 0, record))
          found.push({ mail, date: record.internalDate });
  }
  found.sort((a, b) => a.date - b.date);
  const inbox = positions.inbox ?? { uidValidity: (await reader.inbox()).uidValidity, lastUid: 0 };
  return {
    messages: found.map((entry) => entry.mail),
    cursor: encodeCursor({ inbox, sent: positions.sent ?? null, junk: positions.junk ?? null }),
  };
}
