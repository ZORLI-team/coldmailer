/**
 * Reading a company's account (CR-124): its people grouped by the domain of
 * their address, who introduced or reports to whom, the commitments and
 * notes, and the conversations with it. What came from a mailbox is shown
 * only to those who may read that mailbox (`readable`): manual entries and
 * notes are everyone's who may see the company.
 */
import {
  ACCOUNT_COMMITMENTS_MAX,
  ACCOUNT_NOTE_VERSIONS_MAX,
  ACCOUNT_NOTES_MAX,
  ACCOUNT_SUGGESTIONS_MAX,
  ACCOUNT_THREADS_MAX,
  COMPANIES_PAGE_SIZE,
} from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import {
  accountCommitmentSuggestions,
  accountCommitments,
  accountIntroductions,
  accountNotes,
  accountNoteVersions,
  accountRelationships,
  and,
  asc,
  companies,
  contacts,
  desc,
  eq,
  inboxThreads,
  inJsonList,
  type Row,
  type ScopedRepository,
} from "@ce/db";
import { IMPORT_ERRORS } from "../import/errors.ts";

/** Whether the reader may see what came from this mailbox; null is a person's or agent's entry. */
export type Readable = (mailboxId: string | null) => boolean;

/** Only manual entries: for drafts and readers who may read no mailbox. */
export const manualOnly: Readable = (mailboxId) => mailboxId === null;

/** Readable when manual, or from one of `mailboxIds`. */
export function fromMailboxes(mailboxIds: readonly string[]): Readable {
  const set = new Set(mailboxIds);
  return (mailboxId) => mailboxId === null || set.has(mailboxId);
}

export type CompanyRow = Row<typeof companies>;
export type ContactRow = Row<typeof contacts>;
export type CommitmentRow = Row<typeof accountCommitments>;
export type NoteRow = Row<typeof accountNotes>;
export type NoteVersionRow = Row<typeof accountNoteVersions>;
export type RelationshipRow = Row<typeof accountRelationships>;
export type AccountThreadRow = Row<typeof inboxThreads>;
export type IntroductionRow = Row<typeof accountIntroductions>;
export type SuggestionRow = Row<typeof accountCommitmentSuggestions>;

export interface Account {
  readonly company: CompanyRow;
  readonly people: readonly ContactRow[];
  readonly relationships: readonly RelationshipRow[];
  readonly commitments: readonly CommitmentRow[];
  /** Suggested commitments waiting for a person (CR-131), newest first. */
  readonly suggestions: readonly SuggestionRow[];
  readonly notes: readonly (NoteRow & { readonly versions: readonly NoteVersionRow[] })[];
  readonly threads: readonly AccountThreadRow[];
  /** Introductions by name only that no contact matches yet (CR-130), oldest first. */
  readonly introductions: readonly IntroductionRow[];
}

/** The company, or `company.not_found`. */
export async function companyOf(repository: ScopedRepository, id: string): Promise<CompanyRow> {
  const [row] = await repository.select(companies, { where: eq(companies.id, id), limit: 1 });
  if (row === undefined) throw new AppError(IMPORT_ERRORS.companyNotFound);
  return row;
}

/** The company's commitments the reader may see, newest first, at most `limit`. */
export async function commitmentsOf(
  repository: ScopedRepository,
  companyId: string,
  readable: Readable,
  limit: number = ACCOUNT_COMMITMENTS_MAX,
): Promise<CommitmentRow[]> {
  const rows = await repository.select(accountCommitments, {
    where: eq(accountCommitments.companyId, companyId),
    orderBy: [desc(accountCommitments.saidAt), desc(accountCommitments.id)],
  });
  return rows.filter((row) => readable(row.mailboxId)).slice(0, limit);
}

/** The company's suggested commitments waiting for a person that the reader may see, newest first (CR-131). */
export async function suggestionsOf(
  repository: ScopedRepository,
  companyId: string,
  readable: Readable,
  limit: number = ACCOUNT_SUGGESTIONS_MAX,
): Promise<SuggestionRow[]> {
  const rows = await repository.select(accountCommitmentSuggestions, {
    where: and(
      eq(accountCommitmentSuggestions.companyId, companyId),
      eq(accountCommitmentSuggestions.status, "suggested"),
    ),
    orderBy: [desc(accountCommitmentSuggestions.saidAt), desc(accountCommitmentSuggestions.id)],
  });
  return rows.filter((row) => readable(row.mailboxId)).slice(0, limit);
}

/** The company's notes, newest first, at most `limit`. */
export async function notesOf(
  repository: ScopedRepository,
  companyId: string,
  limit: number = ACCOUNT_NOTES_MAX,
): Promise<NoteRow[]> {
  return await repository.select(accountNotes, {
    where: eq(accountNotes.companyId, companyId),
    orderBy: [desc(accountNotes.updatedAt), desc(accountNotes.id)],
    limit,
  });
}

/** The company's relationships the reader may see. */
export async function relationshipsOf(
  repository: ScopedRepository,
  companyId: string,
  readable: Readable,
): Promise<RelationshipRow[]> {
  const rows = await repository.select(accountRelationships, {
    where: eq(accountRelationships.companyId, companyId),
    orderBy: [asc(accountRelationships.createdAt), asc(accountRelationships.id)],
  });
  return rows.filter((row) => readable(row.mailboxId));
}

/** The company's introductions by name only the reader may see, oldest first (CR-130). */
export async function introductionsOf(
  repository: ScopedRepository,
  companyId: string,
  readable: Readable,
): Promise<IntroductionRow[]> {
  const rows = await repository.select(accountIntroductions, {
    where: eq(accountIntroductions.companyId, companyId),
    orderBy: [asc(accountIntroductions.createdAt), asc(accountIntroductions.nameKey)],
  });
  return rows.filter((row) => readable(row.mailboxId));
}

/** The people at the company, oldest first, at most COMPANIES_PAGE_SIZE. */
export async function peopleOf(
  repository: ScopedRepository,
  companyId: string,
): Promise<ContactRow[]> {
  return await repository.select(contacts, {
    where: eq(contacts.companyId, companyId),
    orderBy: [asc(contacts.id)],
    limit: COMPANIES_PAGE_SIZE,
  });
}

async function versionsOf(repository: ScopedRepository, notes: readonly NoteRow[]) {
  if (notes.length === 0) return [];
  const rows = await repository.select(accountNoteVersions, {
    where: inJsonList(
      accountNoteVersions.noteId,
      notes.map((note) => note.id),
    ),
    orderBy: [desc(accountNoteVersions.version)],
  });
  return notes.map((note) => ({
    ...note,
    versions: rows
      .filter((row) => row.noteId === note.id && row.version < note.version)
      .slice(0, ACCOUNT_NOTE_VERSIONS_MAX),
  }));
}

/** The company's whole account as `mailboxIds` (the reader's readable mailboxes) may see it. */
export async function accountOf(
  repository: ScopedRepository,
  companyId: string,
  mailboxIds: readonly string[],
): Promise<Account> {
  const readable = fromMailboxes(mailboxIds);
  const company = await companyOf(repository, companyId);
  const [people, relationships, introductions, commitments, notes, threads, suggestions] =
    await Promise.all([
      peopleOf(repository, companyId),
      relationshipsOf(repository, companyId, readable),
      introductionsOf(repository, companyId, readable),
      commitmentsOf(repository, companyId, readable),
      notesOf(repository, companyId),
      mailboxIds.length === 0
        ? []
        : repository.select(inboxThreads, {
            where: and(
              eq(inboxThreads.companyId, companyId),
              inJsonList(inboxThreads.mailboxId, [...mailboxIds]),
            ),
            orderBy: [desc(inboxThreads.lastActivityAt)],
            limit: ACCOUNT_THREADS_MAX,
          }),
      suggestionsOf(repository, companyId, readable),
    ]);
  return {
    company,
    people,
    relationships,
    commitments,
    suggestions,
    notes: await versionsOf(repository, notes),
    threads,
    introductions,
  };
}
