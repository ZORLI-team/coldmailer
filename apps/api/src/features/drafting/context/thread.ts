/**
 * Layer 7, the thread (docs/REFERENCE.md, Drafting context): its newest
 * DRAFT_THREAD_MESSAGES_MAX messages oldest first, each with its newest
 * text (quotes and signatures cut, read from R2), who wrote it and when,
 * and a one-line summary for when the context must be trimmed; then each
 * thread with colleagues at the same company, newest first, from this
 * mailbox or shared mailboxes only (a private mailbox's threads never reach
 * another mailbox's drafts): who it is with, a one-line summary, and the
 * start of the last message we sent them (CR-124), so a reply can stay
 * consistent with what they were told.
 */
import {
  DRAFT_COLLEAGUE_SENT_MAX_CHARACTERS,
  DRAFT_COLLEAGUE_THREADS_MAX,
  DRAFT_LINE_MAX_CHARACTERS,
  DRAFT_THREAD_MESSAGES_MAX,
} from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import {
  and,
  contacts,
  desc,
  eq,
  inArray,
  messages,
  ne,
  resourceScopes,
  threadParticipants,
  threads,
  triageResults,
  type Row,
  type ScopedRepository,
  inJsonList,
} from "@ce/db";
import { readStored, type BlobReader, type ReadMessage } from "../../triage/read.ts";
import type { ColleagueThread, ThreadEntry, ThreadLayer } from "./layers.ts";

/** Collapses `text` to one line of at most DRAFT_LINE_MAX_CHARACTERS. */
export function oneLine(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length <= DRAFT_LINE_MAX_CHARACTERS
    ? line
    : `${line.slice(0, DRAFT_LINE_MAX_CHARACTERS - 3).trimEnd()}...`;
}

/** The display name in a From header, such as `Priya Shah` in `"Priya Shah" <priya@...>`. */
export function displayNameOf(from: string | undefined): string | null {
  const name = /^\s*"?([^"<]*?)"?\s*</.exec(from ?? "")?.[1]?.trim() ?? "";
  return name === "" ? null : name;
}

async function readOrNull(blobs: BlobReader, key: string | null): Promise<ReadMessage | null> {
  if (key === null) return null;
  return await readStored(blobs, key);
}

export interface LoadedThread {
  readonly layer: ThreadLayer;
  /** The display name the prospect's message was sent under, if any. */
  readonly prospectName: string | null;
}

/** The start of `text`, at most DRAFT_COLLEAGUE_SENT_MAX_CHARACTERS. */
function clip(text: string): string {
  const flat = text.trim();
  return flat.length <= DRAFT_COLLEAGUE_SENT_MAX_CHARACTERS
    ? flat
    : `${flat.slice(0, DRAFT_COLLEAGUE_SENT_MAX_CHARACTERS - 3).trimEnd()}...`;
}

/** Who each colleague thread is with, and the start of the last message we sent there. */
async function withAndSent(
  repository: ScopedRepository,
  blobs: BlobReader,
  rows: readonly Row<typeof threads>[],
) {
  const ids = rows.map((row) => row.id);
  const contactIds = rows.flatMap((row) => (row.contactId === null ? [] : [row.contactId]));
  const [people, parties, sent] = await Promise.all([
    contactIds.length === 0
      ? []
      : repository.select(contacts, { where: inJsonList(contacts.id, contactIds) }),
    repository.select(threadParticipants, { where: inJsonList(threadParticipants.threadId, ids) }),
    Promise.all(
      ids.map(async (id) => {
        const [last] = await repository.select(messages, {
          where: and(
            eq(messages.threadId, id),
            eq(messages.direction, "outbound"),
            eq(messages.status, "sent"),
          ),
          orderBy: [desc(messages.sentAt), desc(messages.createdAt)],
          limit: 1,
        });
        const read = await readOrNull(blobs, last?.rawKey ?? null).catch(() => null);
        return read === null || read.text.trim() === "" ? null : clip(read.text);
      }),
    ),
  ]);
  return rows.map((row, at) => {
    const person = people.find((each) => each.id === row.contactId);
    const address = parties.find((each) => each.threadId === row.id)?.address ?? null;
    return { with: person?.name ?? person?.email ?? address, lastSent: sent[at] ?? null };
  });
}

async function colleaguesOf(
  repository: ScopedRepository,
  blobs: BlobReader,
  thread: Row<typeof threads>,
): Promise<ColleagueThread[]> {
  if (thread.companyId === null) return [];
  const shared = await repository.select(resourceScopes, {
    where: and(
      eq(resourceScopes.resourceType, "mailbox"),
      eq(resourceScopes.scope, "shared"),
      eq(resourceScopes.state, "active"),
    ),
  });
  const mailboxIds = [thread.mailboxId, ...shared.map((row) => row.resourceId)];
  const rows = await repository.select(threads, {
    where: and(
      eq(threads.companyId, thread.companyId),
      ne(threads.id, thread.id),
      inJsonList(threads.mailboxId, mailboxIds),
    ),
    orderBy: [desc(threads.lastMessageAt)],
    limit: DRAFT_COLLEAGUE_THREADS_MAX,
  });
  if (rows.length === 0) return [];
  const [labels, details] = await Promise.all([
    repository.select(triageResults, {
      where: inJsonList(
        triageResults.threadId,
        rows.map((row) => row.id),
      ),
      orderBy: [desc(triageResults.createdAt)],
    }),
    withAndSent(repository, blobs, rows),
  ]);
  return rows.map((row, at) => {
    const summary = labels.find((label) => label.threadId === row.id)?.summary ?? null;
    return {
      subject: oneLine(row.subject),
      at: new Date(row.lastMessageAt).toISOString(),
      summary: oneLine(
        summary ?? (row.lastInboundAt === null ? "No reply yet." : "They replied; no summary."),
      ),
      with: details[at]?.with ?? null,
      lastSent: details[at]?.lastSent ?? null,
    };
  });
}

/** The thread layer for `thread`, answering `basisId`. */
export async function loadThread(
  repository: ScopedRepository,
  blobs: BlobReader,
  thread: Row<typeof threads>,
  basisId: Id<"msg">,
): Promise<LoadedThread> {
  const rows = await repository.select(messages, {
    where: and(eq(messages.threadId, thread.id), inArray(messages.status, ["sent", "received"])),
    orderBy: [desc(messages.sentAt), desc(messages.createdAt)],
    limit: DRAFT_THREAD_MESSAGES_MAX,
  });
  const ordered = [...rows].reverse();
  const [read, labels, colleagues] = await Promise.all([
    Promise.all(ordered.map((row) => readOrNull(blobs, row.rawKey))),
    repository.select(triageResults, {
      where: inJsonList(
        triageResults.messageId,
        ordered.map((row) => row.id),
      ),
    }),
    colleaguesOf(repository, blobs, thread),
  ]);
  const entries: ThreadEntry[] = ordered.map((row, at) => {
    const text = read[at]?.text ?? "";
    const summary = labels.find((label) => label.messageId === row.id)?.summary ?? null;
    return {
      label: `M${String(at + 1)}`,
      id: row.id,
      from: row.direction === "outbound" ? "us" : "them",
      at: new Date(row.sentAt ?? row.createdAt).toISOString(),
      text,
      summary: oneLine(summary ?? text),
      summarised: false,
    };
  });
  const basis = ordered.findIndex((row) => row.id === basisId);
  return {
    layer: { subject: thread.subject, messages: entries, colleagues },
    prospectName: displayNameOf(read[basis]?.headers.get("from")?.[0]),
  };
}
