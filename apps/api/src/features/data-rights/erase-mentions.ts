/**
 * Deleting a person where others wrote about them (CR-223): evidence, site
 * signals, account notes with their versions, what research says of their
 * company, emails to colleagues nobody approved yet, and what a label of
 * someone else's mail read about them. An address is theirs anywhere; a name
 * only at one of their companies, since the same name elsewhere is someone
 * else's (CR-139).
 */
import {
  accountNotes,
  accountNoteVersions,
  and,
  angleReviews,
  angles,
  containsAny,
  eq,
  evidence,
  inJsonList,
  not,
  or,
  researchBriefs,
  siteSignals,
  triageResults,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";
import type { Person } from "./person.ts";

type Named = Pick<Person, "addresses" | "names" | "companyIds">;
type Column = Parameters<typeof containsAny>[0];

/** Whether one of `columns` holds an address of theirs, or their name in a row of their company. */
function naming(columns: readonly Column[], companyId: Column, person: Named) {
  const { addresses, names, companyIds } = person;
  return or(
    ...(addresses.length === 0 ? [] : columns.map((column) => containsAny(column, addresses))),
    ...(names.length === 0 || companyIds.length === 0
      ? []
      : [
          and(
            inJsonList(companyId, companyIds),
            or(...columns.map((column) => containsAny(column, names))),
          ),
        ]),
  );
}

const ANGLE_TEXT = [
  ...[angles.useCase, angles.pain, angles.doubt, angles.slots, angles.editedSlots],
  ...[angles.subject, angles.body, angles.claims],
];

/** In batch order: a note's versions go before it, while the note still says whose company it is of. */
export function eraseMentions(repository: ScopedRepository, person: Named): ScopedQuery<unknown>[] {
  const quotes = [...person.addresses, ...person.names];
  if (quotes.length === 0) return [];
  const inNote = naming([accountNotes.text], accountNotes.companyId, person);
  return [
    ...[evidence.snippet, evidence.fact, evidence.pageTitle].map((column) =>
      repository.delete(evidence, containsAny(column, quotes)),
    ),
    repository.delete(siteSignals, containsAny(siteSignals.snippet, quotes)),
    repository.delete(
      accountNoteVersions,
      repository.exists(
        accountNotes,
        and(
          eq(accountNotes.id, accountNoteVersions.noteId),
          or(inNote, naming([accountNoteVersions.text], accountNotes.companyId, person)),
        ),
      ),
    ),
    repository.delete(accountNotes, inNote),
    // The next research of the company writes them again, without the person.
    repository.update(
      researchBriefs,
      { brief: null, facts: null },
      naming([researchBriefs.brief, researchBriefs.facts], researchBriefs.companyId, person),
    ),
    repository.delete(
      angles,
      and(
        naming(ANGLE_TEXT, angles.companyId, person),
        not(
          repository.exists(
            angleReviews,
            and(eq(angleReviews.contactId, angles.contactId), eq(angleReviews.runId, angles.runId)),
          ),
        ),
      ),
    ),
    ...[triageResults.summary, triageResults.details].map((column) =>
      repository.update(
        triageResults,
        { summary: null, details: null },
        containsAny(column, quotes),
      ),
    ),
  ];
}
