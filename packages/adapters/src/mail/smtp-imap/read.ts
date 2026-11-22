/**
 * Reading an IMAP mailbox (AC-F020-2): the position now (no history is
 * read), what arrived above the last seen UID in the inbox and the Sent
 * folder (oldest first, at most `limit`, without marking anything read),
 * and, after a UIDVALIDITY change, a re-read of the given outreach threads
 * by their Message-IDs with a fresh position.
 */
import type {
  ChangeBatch,
  FetchedMail,
  MailFolder,
  ResyncResult,
  ThreadLocator,
} from "../contract/types.ts";
import { decodeCursor, encodeCursor, type FolderPosition } from "./cursor.ts";
import {
  examine,
  lastUid,
  uidFetch,
  uidsAbove,
  uidSearch,
  type FetchedRecord,
  type FolderState,
} from "./imap/mailbox.ts";
import type { ImapSession } from "./imap/session.ts";
import { uidSet } from "./imap/syntax.ts";

export const INBOX = "INBOX";

interface Candidate {
  readonly folder: MailFolder;
  readonly uid: number;
  readonly internalDate: number;
}

/** Tracks the selected folder so each is EXAMINEd once per pass. */
function folderReader(session: ImapSession, sentFolder: string | null) {
  let selected: string | null = null;
  const states = new Map<string, FolderState>();
  const nameOf = (folder: MailFolder) => (folder === "inbox" ? INBOX : sentFolder);
  return {
    async select(folder: MailFolder): Promise<FolderState | null> {
      const name = nameOf(folder);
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
      if (selected !== INBOX || !states.has(INBOX)) {
        states.set(INBOX, await examine(session, INBOX));
        selected = INBOX;
      }
      return states.get(INBOX) ?? examine(session, INBOX);
    },
    async fetch(folder: MailFolder, uids: readonly number[], withBody: boolean) {
      if (uids.length === 0) return [];
      await this.select(folder);
      return uidFetch(session, uidSet(uids), withBody);
    },
  };
}

function toMail(folder: MailFolder, uidValidity: number, record: FetchedRecord): FetchedMail[] {
  if (record.raw === null) return [];
  return [
    {
      providerMessageId: `${folder}:${String(uidValidity)}:${String(record.uid)}`,
      providerThreadId: null,
      folder,
      receivedAt: new Date(record.internalDate).toISOString(),
      raw: record.raw,
    },
  ];
}

/** Merges two folders' candidates by date, the inbox first on a tie; each stays in UID order. */
function mergeByDate(inbox: Candidate[], sent: Candidate[], limit: number): Candidate[] {
  const merged: Candidate[] = [];
  let i = 0;
  let j = 0;
  while (merged.length < limit && (i < inbox.length || j < sent.length)) {
    const a = inbox[i];
    const b = sent[j];
    if (a && (!b || a.internalDate <= b.internalDate)) {
      merged.push(a);
      i += 1;
    } else if (b) {
      merged.push(b);
      j += 1;
    }
  }
  return merged;
}

/** The mailbox as it is now, as a cursor. */
export async function currentCursor(
  session: ImapSession,
  sentFolder: string | null,
): Promise<string> {
  const reader = folderReader(session, sentFolder);
  const position = async (folder: MailFolder): Promise<FolderPosition | null> => {
    const state = await reader.select(folder);
    return state && { uidValidity: state.uidValidity, lastUid: await lastUid(session, state) };
  };
  const inboxState = await reader.inbox();
  const inbox = {
    uidValidity: inboxState.uidValidity,
    lastUid: await lastUid(session, inboxState),
  };
  return encodeCursor({ inbox, sent: await position("sent") });
}

export async function readChangesFrom(
  session: ImapSession,
  sentFolder: string | null,
  text: string,
  limit: number,
): Promise<ChangeBatch> {
  const cursor = decodeCursor(text);
  if (cursor === null) return { kind: "expired" };
  const reader = folderReader(session, sentFolder);
  const inboxState = await reader.inbox();
  if (inboxState.uidValidity !== cursor.inbox.uidValidity) return { kind: "expired" };
  const inboxUids = await uidsAbove(session, cursor.inbox.lastUid, inboxState);

  let sentPosition = cursor.sent;
  let sentUids: number[] = [];
  const sentState = await reader.select("sent");
  if (sentState !== null && cursor.sent === null)
    // A Sent folder created since: read it from now on.
    sentPosition = {
      uidValidity: sentState.uidValidity,
      lastUid: await lastUid(session, sentState),
    };
  else if (sentState !== null && cursor.sent !== null) {
    if (sentState.uidValidity !== cursor.sent.uidValidity) return { kind: "expired" };
    sentUids = await uidsAbove(session, cursor.sent.lastUid, sentState);
  }

  const pick = async (folder: MailFolder, uids: number[]): Promise<Candidate[]> => {
    const wanted = uids.slice(0, limit);
    if (inboxUids.length === 0 || sentUids.length === 0)
      return wanted.map((uid) => ({ folder, uid, internalDate: 0 }));
    const dated = await reader.fetch(folder, wanted, false);
    return dated.map((record) => ({ folder, uid: record.uid, internalDate: record.internalDate }));
  };
  const chosen = mergeByDate(await pick("inbox", inboxUids), await pick("sent", sentUids), limit);

  const byFolder = async (folder: MailFolder, validity: number | undefined) => {
    const uids = chosen.filter((entry) => entry.folder === folder).map((entry) => entry.uid);
    const records = await reader.fetch(folder, uids, true);
    return new Map(records.flatMap((r) => toMail(folder, validity ?? 0, r).map((m) => [r.uid, m])));
  };
  const fetched = {
    inbox: await byFolder("inbox", inboxState.uidValidity),
    sent: await byFolder("sent", sentPosition?.uidValidity),
  };
  const messages = chosen.flatMap((entry) => fetched[entry.folder].get(entry.uid) ?? []);
  const highest = (folder: MailFolder, after: number) =>
    Math.max(after, ...chosen.filter((e) => e.folder === folder).map((e) => e.uid));
  return {
    kind: "changes",
    messages,
    cursor: encodeCursor({
      inbox: {
        uidValidity: inboxState.uidValidity,
        lastUid: highest("inbox", cursor.inbox.lastUid),
      },
      sent: sentPosition && { ...sentPosition, lastUid: highest("sent", sentPosition.lastUid) },
    }),
    more: inboxUids.length + sentUids.length > chosen.length,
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

/** Re-reads the given threads in the inbox and Sent, up to the fresh position it answers. */
export async function resyncThreads(
  session: ImapSession,
  sentFolder: string | null,
  threads: readonly ThreadLocator[],
): Promise<ResyncResult> {
  const reader = folderReader(session, sentFolder);
  const ids = [...new Set(threads.flatMap((thread) => thread.messageIds))];
  const positions: Partial<Record<MailFolder, FolderPosition>> = {};
  const found: { mail: FetchedMail; date: number }[] = [];
  for (const folder of ["inbox", "sent"] as const) {
    const state = folder === "inbox" ? await reader.inbox() : await reader.select(folder);
    if (state === null) continue;
    const position = { uidValidity: state.uidValidity, lastUid: await lastUid(session, state) };
    positions[folder] = position;
    const uids = new Set<number>();
    for (const id of ids)
      for (const uid of await uidSearch(session, threadSearch(id)))
        if (uid <= position.lastUid) uids.add(uid);
    for (const record of await reader.fetch(folder, [...uids], true))
      for (const mail of toMail(folder, state.uidValidity, record))
        found.push({ mail, date: record.internalDate });
  }
  found.sort((a, b) => a.date - b.date);
  const inbox = positions.inbox ?? { uidValidity: (await reader.inbox()).uidValidity, lastUid: 0 };
  return {
    messages: found.map((entry) => entry.mail),
    cursor: encodeCursor({ inbox, sent: positions.sent ?? null }),
  };
}
