/**
 * The account layer of a reply draft (CR-124): what was already said to
 * anyone at the prospect's company (commitments, newest first, at most
 * DRAFT_ACCOUNT_COMMITMENTS_MAX), the account notes and who introduced or
 * reports to whom. Like the colleague threads, what came from a mailbox
 * reaches the draft only when it is this mailbox or a shared one, so a
 * private mailbox's commitments never reach another mailbox's drafts.
 */
import { DRAFT_ACCOUNT_COMMITMENTS_MAX, DRAFT_ACCOUNT_NOTES_MAX } from "@ce/core/constants";
import { and, contacts, eq, resourceScopes, type Row, type ScopedRepository } from "@ce/db";
import type { SourceAnswers, SourceRequest } from "../drafting/index.ts";
import { commitmentsOf, fromMailboxes, notesOf, relationshipsOf } from "./store.ts";

type ContactRow = Row<typeof contacts>;

/** This mailbox and the workspace's shared ones: the colleague threads rule. */
export async function draftMailboxes(
  repository: ScopedRepository,
  mailboxId: string,
): Promise<string[]> {
  const shared = await repository.select(resourceScopes, {
    where: and(
      eq(resourceScopes.resourceType, "mailbox"),
      eq(resourceScopes.scope, "shared"),
      eq(resourceScopes.state, "active"),
    ),
  });
  return [mailboxId, ...shared.map((row) => row.resourceId)];
}

function who(person: ContactRow | undefined, address: string | null): string | null {
  if (person === undefined) return address;
  const name = person.name ?? person.email ?? address;
  return person.title === null ? name : `${name ?? ""} (${person.title})`;
}

export async function accountSource(
  request: SourceRequest,
): Promise<SourceAnswers["account"] | null> {
  const { repository, companyId } = request;
  if (companyId === null) return null;
  const readable = fromMailboxes(await draftMailboxes(repository, request.mailboxId));
  const [commitments, notes, relationships, people] = await Promise.all([
    commitmentsOf(repository, companyId, readable, DRAFT_ACCOUNT_COMMITMENTS_MAX),
    notesOf(repository, companyId, DRAFT_ACCOUNT_NOTES_MAX),
    relationshipsOf(repository, companyId, readable),
    repository.select(contacts, { where: eq(contacts.companyId, companyId) }),
  ]);
  if (commitments.length === 0 && notes.length === 0 && relationships.length === 0) return null;
  const byId = new Map(people.map((person) => [person.id, person]));
  return {
    commitments: commitments.map((row) => ({
      id: row.id,
      kind: row.kind,
      text: row.text,
      value: row.value,
      to: who(row.contactId === null ? undefined : byId.get(row.contactId), row.toAddress),
      at: new Date(row.saidAt).toISOString(),
    })),
    notes: notes.map((note) => note.text),
    relationships: relationships.map((row) => {
      const person = who(byId.get(row.contactId), null) ?? "someone";
      const related = who(byId.get(row.relatedContactId), null) ?? "someone";
      return row.kind === "introduced_by"
        ? `${related} introduced ${person}`
        : `${person} reports to ${related}`;
    }),
  };
}
