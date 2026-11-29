/**
 * A company's timeline (CR-131): who said what to whom, newest first, in
 * one list across every thread and mailbox the reader may read in full
 * (the account's rule, `store.ts`): messages (subject and the start of the
 * text), commitments made, suggestions kept or dismissed, notes and each
 * of their versions, relationships and introductions recorded, and
 * attribute values set on the company and its people.
 *
 * Paged with an opaque cursor (the last entry's time and key), so a page
 * never repeats or skips an entry when newer ones arrive; entries with the
 * same time are ordered by key. Only the page's messages are read from R2.
 */
import {
  ACCOUNT_TIMELINE_PAGE_SIZE,
  ACCOUNT_TIMELINE_SNIPPET_MAX_CHARACTERS,
} from "@ce/core/constants";
import {
  accountCommitmentSuggestions,
  accountCommitments,
  accountIntroductions,
  accountNotes,
  accountNoteVersions,
  accountRelationships,
  and,
  attributeDefinitions,
  attributeValues,
  contacts,
  eq,
  inJsonList,
  isNull,
  messages,
  threads,
  type Row,
  type ScopedRepository,
} from "@ce/db";
import { textsOf } from "../inbox/thread.ts";
import type { BlobReader } from "../triage/read.ts";
import { companyOf, fromMailboxes, type CompanyRow, type Readable } from "./store.ts";
import {
  cursorOf,
  newestFirst,
  parseCursor,
  type TimelineEntry,
  type TimelinePage,
} from "./timeline-entries.ts";

export {
  cursorOf,
  parseCursor,
  type TimelineEntry,
  type TimelinePage,
} from "./timeline-entries.ts";

type ContactRow = Row<typeof contacts>;

function nameOf(person: ContactRow | undefined, fallback: string | null): string | null {
  return person?.name ?? person?.email ?? fallback;
}

async function messageEntries(
  repository: ScopedRepository,
  companyId: string,
  mailboxIds: readonly string[],
): Promise<{ entries: TimelineEntry[]; rawKeys: Map<string, string | null> }> {
  const none = { entries: [], rawKeys: new Map<string, string | null>() };
  if (mailboxIds.length === 0) return none;
  const linked = await repository.select(threads, { where: eq(threads.companyId, companyId) });
  if (linked.length === 0) return none;
  const rows = await repository.select(messages, {
    where: and(
      inJsonList(
        messages.threadId,
        linked.map((row) => row.id),
      ),
      inJsonList(messages.mailboxId, [...mailboxIds]),
    ),
  });
  const shown = rows.filter((row) => row.direction === "inbound" || row.status === "sent");
  return {
    entries: shown.map((row) => ({
      type: "message" as const,
      key: `msg:${row.id}`,
      at: row.sentAt ?? row.createdAt,
      threadId: row.threadId,
      by: row.fromAddress,
      messageId: row.id,
      direction: row.direction,
      from: row.fromAddress,
      to: [...row.addresses.to, ...row.addresses.cc],
      subject: row.subject,
      snippet: null,
    })),
    rawKeys: new Map(shown.map((row) => [`msg:${row.id}`, row.rawKey])),
  };
}

async function memoryEntries(
  repository: ScopedRepository,
  company: CompanyRow,
  readable: Readable,
): Promise<TimelineEntry[]> {
  const companyId = company.id;
  const [people, made, decided, notes, relationships, introductions] = await Promise.all([
    repository.select(contacts, { where: eq(contacts.companyId, companyId) }),
    repository.select(accountCommitments, { where: eq(accountCommitments.companyId, companyId) }),
    repository.select(accountCommitmentSuggestions, {
      where: eq(accountCommitmentSuggestions.companyId, companyId),
    }),
    repository.select(accountNotes, { where: eq(accountNotes.companyId, companyId) }),
    repository.select(accountRelationships, {
      where: eq(accountRelationships.companyId, companyId),
    }),
    repository.select(accountIntroductions, {
      where: eq(accountIntroductions.companyId, companyId),
    }),
  ]);
  const byId = new Map(people.map((person) => [person.id, person]));
  const to = (contactId: string | null, address: string | null) =>
    nameOf(contactId === null ? undefined : byId.get(contactId), address);
  const versions =
    notes.length === 0
      ? []
      : await repository.select(accountNoteVersions, {
          where: inJsonList(
            accountNoteVersions.noteId,
            notes.map((note) => note.id),
          ),
        });
  const entries: TimelineEntry[] = [
    ...made
      .filter((row) => readable(row.mailboxId))
      .map((row) => ({
        type: "commitment_made" as const,
        key: `cmt:${row.id}`,
        at: row.saidAt,
        threadId: row.threadId,
        by: row.changedBy,
        kind: row.kind,
        text: row.text,
        to: to(row.contactId, row.toAddress),
      })),
    ...decided
      .filter((row) => row.status !== "suggested" && readable(row.mailboxId))
      .map((row) => ({
        type:
          row.status === "kept" ? ("commitment_kept" as const) : ("commitment_dismissed" as const),
        key: `cms:${row.id}`,
        at: row.decidedAt ?? row.updatedAt,
        threadId: row.threadId,
        by: row.decidedBy,
        kind: row.kind,
        text: row.text,
        to: to(row.contactId, row.toAddress),
      })),
    ...versions.map((row) => ({
      type: row.version === 1 ? ("note_added" as const) : ("note_edited" as const),
      key: `note:${row.noteId}:${String(row.version).padStart(6, "0")}`,
      at: row.createdAt,
      threadId: null,
      by: row.changedBy,
      noteId: row.noteId,
      version: row.version,
      text: row.text,
    })),
    ...relationships
      .filter((row) => readable(row.mailboxId))
      .map((row) => ({
        type: "relationship_added" as const,
        key: `rel:${row.id}`,
        at: row.createdAt,
        threadId: row.threadId,
        by: row.changedBy,
        kind: row.kind,
        person: to(row.contactId, null) ?? row.contactId,
        related: to(row.relatedContactId, null) ?? row.relatedContactId,
      })),
    ...introductions
      .filter((row) => readable(row.mailboxId))
      .map((row) => ({
        type: "introduction_added" as const,
        key: `intro:${row.introducedBy}:${row.nameKey}`,
        at: row.createdAt,
        threadId: row.threadId,
        by: row.introducedBy,
        name: row.name,
        introducedBy: to(row.introducedBy, null) ?? row.introducedBy,
      })),
  ];
  return [...entries, ...(await attributeEntries(repository, company, people))];
}

async function attributeEntries(
  repository: ScopedRepository,
  company: CompanyRow,
  people: readonly ContactRow[],
): Promise<TimelineEntry[]> {
  const names = new Map<string, string>([[company.id, company.name ?? company.domain]]);
  for (const person of people) names.set(person.id, nameOf(person, person.id) ?? person.id);
  const [values, definitions] = await Promise.all([
    repository.select(attributeValues, {
      where: inJsonList(attributeValues.entityId, [...names.keys()]),
    }),
    repository.select(attributeDefinitions, { where: isNull(attributeDefinitions.archivedAt) }),
  ]);
  const byId = new Map(definitions.map((row) => [row.id, row]));
  return values.flatMap((row) => {
    const definition = byId.get(row.attributeId);
    if (definition === undefined || row.appliesTo === "member") return [];
    return [
      {
        type: "attribute_set" as const,
        key: `attr:${row.attributeId}:${row.entityId}`,
        at: row.setAt,
        threadId: null,
        by: row.setBy,
        attribute: { key: definition.key, title: definition.title },
        on: names.get(row.entityId) ?? row.entityId,
        value: String(row.value),
      },
    ];
  });
}

function snippetOf(text: string | null): string | null {
  if (text === null) return null;
  const line = text.replace(/\s+/g, " ").trim();
  if (line === "") return null;
  return line.length <= ACCOUNT_TIMELINE_SNIPPET_MAX_CHARACTERS
    ? line
    : `${line.slice(0, ACCOUNT_TIMELINE_SNIPPET_MAX_CHARACTERS - 1).trimEnd()}…`;
}

/** One page of the company's timeline, as `mailboxIds` (the reader's readable mailboxes) may see it. */
export async function timelineOf(
  repository: ScopedRepository,
  blobs: BlobReader,
  input: {
    readonly companyId: string;
    readonly mailboxIds: readonly string[];
    readonly cursor?: string | undefined;
    readonly limit?: number | undefined;
  },
): Promise<TimelinePage> {
  const limit = input.limit ?? ACCOUNT_TIMELINE_PAGE_SIZE;
  const after = input.cursor === undefined ? null : parseCursor(input.cursor);
  const company = await companyOf(repository, input.companyId);
  const [sent, memory] = await Promise.all([
    messageEntries(repository, company.id, input.mailboxIds),
    memoryEntries(repository, company, fromMailboxes(input.mailboxIds)),
  ]);
  const all: TimelineEntry[] = [...sent.entries, ...memory];
  const older = after === null ? all : all.filter((entry) => newestFirst(after, entry) < 0);
  const page = older.sort(newestFirst).slice(0, limit + 1);
  const shown = page.slice(0, limit);
  const texts = await textsOf(
    blobs,
    shown.map((entry) => sent.rawKeys.get(entry.key) ?? null),
  );
  const items = shown.map((entry, at): TimelineEntry =>
    entry.type === "message" ? { ...entry, snippet: snippetOf(texts[at] ?? null) } : entry,
  );
  const last = shown.at(-1);
  return { items, next: page.length > limit && last !== undefined ? cursorOf(last) : null };
}
