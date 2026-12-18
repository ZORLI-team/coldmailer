/**
 * Changing a company's account by hand or by an agent (CR-124): add, edit
 * and remove commitments, notes (each save a new version, kept with who
 * saved it and when) and relationships, and remove an introduction by
 * name only that no contact matches yet (CR-130). A commitment's value (the price,
 * discount or term it states) is read from its text, as extraction reads
 * it, so the checker compares drafts with it the same way. What came from
 * a mailbox the person may not read is not theirs to change. A removal
 * leaves an account history row in the same batch (CR-133, `history.ts`),
 * so the timeline still shows what was removed, by whom and when.
 */
import { AppError } from "@ce/core/errors";
import { newId } from "@ce/core/ids";
import {
  accountCommitments,
  accountIntroductions,
  accountNotes,
  accountNoteVersions,
  accountRelationships,
  and,
  contacts,
  eq,
  inJsonList,
  type CommitmentKind,
  type CommitmentValue,
  type Database,
  type RelationshipKind,
} from "@ce/db";
import { ACCOUNT_ERRORS } from "./errors.ts";
import {
  removalRow,
  removedCommitment,
  removedIntroduction,
  removedNote,
  removedRelationship,
} from "./history.ts";
import { nameKeyOf } from "./introductions.ts";
import { commitmentsIn } from "./parse.ts";
import { companyOf, type Readable } from "./store.ts";

export interface EditContext {
  readonly db: Database;
  readonly workspaceId: string;
  /** Who changes it: a user id or an agent's. */
  readonly actor: string;
  readonly readable: Readable;
  readonly now: () => number;
}

export interface CommitmentInput {
  readonly kind: CommitmentKind;
  readonly text: string;
  readonly contactId?: string | null | undefined;
  readonly saidAt?: number | undefined;
}

/** The value a commitment of `kind` states in `text`, or null (promises, next steps, or none). */
export function valueOf(kind: CommitmentKind, text: string): CommitmentValue | null {
  return commitmentsIn(text).find((each) => each.kind === kind)?.value ?? null;
}

async function contactAt(context: EditContext, companyId: string, contactId: string) {
  const [row] = await context.db
    .forWorkspace(context.workspaceId)
    .select(contacts, { where: eq(contacts.id, contactId), limit: 1 });
  if (row?.companyId !== companyId) throw new AppError(ACCOUNT_ERRORS.notAtCompany);
  return row;
}

export async function addCommitment(
  context: EditContext,
  companyId: string,
  input: CommitmentInput,
) {
  const repository = context.db.forWorkspace(context.workspaceId);
  await companyOf(repository, companyId);
  const contact =
    input.contactId == null ? null : await contactAt(context, companyId, input.contactId);
  const id = newId("cmt");
  const [row] = await repository.insert(accountCommitments, {
    id,
    companyId,
    kind: input.kind,
    text: input.text,
    value: valueOf(input.kind, input.text),
    contactId: contact?.id ?? null,
    toAddress: contact?.email ?? null,
    saidAt: input.saidAt ?? context.now(),
    threadId: null,
    messageId: null,
    mailboxId: null,
    source: "manual",
    changedBy: context.actor,
    dedupeKey: id,
  });
  if (row === undefined) throw new AppError(ACCOUNT_ERRORS.commitmentNotFound);
  return row;
}

async function commitmentOf(context: EditContext, companyId: string, id: string) {
  const [row] = await context.db.forWorkspace(context.workspaceId).select(accountCommitments, {
    where: and(eq(accountCommitments.id, id), eq(accountCommitments.companyId, companyId)),
    limit: 1,
  });
  if (row === undefined || !context.readable(row.mailboxId))
    throw new AppError(ACCOUNT_ERRORS.commitmentNotFound);
  return row;
}

export async function updateCommitment(
  context: EditContext,
  companyId: string,
  id: string,
  input: Partial<CommitmentInput>,
) {
  const current = await commitmentOf(context, companyId, id);
  const kind = input.kind ?? current.kind;
  const text = input.text ?? current.text;
  // The figure is read again only when what was said changed, so one a person confirmed stays.
  const reworded = kind !== current.kind || text !== current.text;
  const contact =
    input.contactId === undefined
      ? undefined
      : input.contactId === null
        ? null
        : await contactAt(context, companyId, input.contactId);
  const [row] = await context.db.forWorkspace(context.workspaceId).update(
    accountCommitments,
    {
      kind,
      text,
      value: reworded ? valueOf(kind, text) : current.value,
      ...(contact === undefined
        ? {}
        : { contactId: contact?.id ?? null, toAddress: contact?.email ?? null }),
      ...(input.saidAt === undefined ? {} : { saidAt: input.saidAt }),
      changedBy: context.actor,
    },
    eq(accountCommitments.id, id),
  );
  if (row === undefined) throw new AppError(ACCOUNT_ERRORS.commitmentNotFound);
  return row;
}

export async function removeCommitment(context: EditContext, companyId: string, id: string) {
  const current = await commitmentOf(context, companyId, id);
  const repository = context.db.forWorkspace(context.workspaceId);
  await context.db.batch([
    repository.delete(accountCommitments, eq(accountCommitments.id, id)),
    removalRow(repository, context, removedCommitment(current)),
  ]);
  return current;
}

export async function addNote(context: EditContext, companyId: string, text: string) {
  const { db, workspaceId, actor } = context;
  const repository = db.forWorkspace(workspaceId);
  await companyOf(repository, companyId);
  const id = newId("acn");
  const [saved] = await db.batch([
    repository.insert(accountNotes, { id, companyId, text, version: 1, changedBy: actor }),
    repository.insert(accountNoteVersions, { noteId: id, version: 1, text, changedBy: actor }),
  ]);
  const [row] = saved;
  if (row === undefined) throw new AppError(ACCOUNT_ERRORS.noteNotFound);
  return row;
}

async function noteOf(context: EditContext, companyId: string, id: string) {
  const [row] = await context.db.forWorkspace(context.workspaceId).select(accountNotes, {
    where: and(eq(accountNotes.id, id), eq(accountNotes.companyId, companyId)),
    limit: 1,
  });
  if (row === undefined) throw new AppError(ACCOUNT_ERRORS.noteNotFound);
  return row;
}

/** Saves `text` as the note's next version; `version` is the one the person edited, when given. */
export async function updateNote(
  context: EditContext,
  companyId: string,
  id: string,
  input: { readonly text: string; readonly version?: number | undefined },
) {
  const { db, workspaceId, actor } = context;
  const current = await noteOf(context, companyId, id);
  if (input.version !== undefined && input.version !== current.version)
    throw new AppError(ACCOUNT_ERRORS.noteChanged);
  const repository = db.forWorkspace(workspaceId);
  const version = current.version + 1;
  const [updated] = await db.batch([
    repository.update(
      accountNotes,
      { text: input.text, version, changedBy: actor },
      and(eq(accountNotes.id, id), eq(accountNotes.version, current.version)),
    ),
    repository.insert(
      accountNoteVersions,
      { noteId: id, version, text: input.text, changedBy: actor },
      { ignoreConflicts: true },
    ),
  ]);
  const [row] = updated;
  if (row === undefined) throw new AppError(ACCOUNT_ERRORS.noteChanged);
  return row;
}

export async function removeNote(context: EditContext, companyId: string, id: string) {
  const current = await noteOf(context, companyId, id);
  const repository = context.db.forWorkspace(context.workspaceId);
  await context.db.batch([
    repository.delete(accountNoteVersions, eq(accountNoteVersions.noteId, id)),
    repository.delete(accountNotes, eq(accountNotes.id, id)),
    removalRow(repository, context, removedNote(current)),
  ]);
  return current;
}

export async function addRelationship(
  context: EditContext,
  companyId: string,
  input: { kind: RelationshipKind; contactId: string; relatedContactId: string },
) {
  const repository = context.db.forWorkspace(context.workspaceId);
  await companyOf(repository, companyId);
  if (input.contactId === input.relatedContactId) throw new AppError(ACCOUNT_ERRORS.notAtCompany);
  const people = await repository.select(contacts, {
    where: inJsonList(contacts.id, [input.contactId, input.relatedContactId]),
  });
  if (people.length !== 2 || people.some((person) => person.companyId !== companyId))
    throw new AppError(ACCOUNT_ERRORS.notAtCompany);
  const [row] = await repository.insert(
    accountRelationships,
    {
      id: newId("rel"),
      companyId,
      ...input,
      threadId: null,
      mailboxId: null,
      source: "manual",
      changedBy: context.actor,
    },
    { ignoreConflicts: true },
  );
  if (row === undefined) throw new AppError(ACCOUNT_ERRORS.relationshipExists);
  return row;
}

export async function removeRelationship(context: EditContext, companyId: string, id: string) {
  const repository = context.db.forWorkspace(context.workspaceId);
  const [row] = await repository.select(accountRelationships, {
    where: and(eq(accountRelationships.id, id), eq(accountRelationships.companyId, companyId)),
    limit: 1,
  });
  if (row === undefined || !context.readable(row.mailboxId))
    throw new AppError(ACCOUNT_ERRORS.relationshipNotFound);
  await context.db.batch([
    repository.delete(accountRelationships, eq(accountRelationships.id, id)),
    removalRow(repository, context, removedRelationship(row)),
  ]);
  return row;
}

/**
 * Removes an introduction by name only (CR-130): the name `introducedBy`
 * gave, matched as introductions are (case and spaces folded). Readable as
 * a relationship is: what came from a mailbox the person may not read is
 * not theirs to remove.
 */
export async function removeIntroduction(
  context: EditContext,
  companyId: string,
  introducedBy: string,
  name: string,
) {
  const repository = context.db.forWorkspace(context.workspaceId);
  const where = and(
    eq(accountIntroductions.companyId, companyId),
    eq(accountIntroductions.introducedBy, introducedBy),
    eq(accountIntroductions.nameKey, nameKeyOf(name)),
  );
  const [row] = await repository.select(accountIntroductions, { where, limit: 1 });
  if (row === undefined || !context.readable(row.mailboxId))
    throw new AppError(ACCOUNT_ERRORS.introductionNotFound);
  await context.db.batch([
    repository.delete(accountIntroductions, where),
    removalRow(repository, context, removedIntroduction(row)),
  ]);
  return row;
}
