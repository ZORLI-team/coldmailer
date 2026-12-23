/**
 * People added to a company after it was researched for a persona (CR-175):
 * the company fits, its research is saved, and the run wrote them no first
 * email, so nothing would ever bring them to Review. Left out: people a
 * sequence is emailing, contacts a reply closed, archived companies and
 * companies on the do-not-contact list. A company takes
 * MAX_CONTACTS_PER_COMPANY people; the ones over that are listed with the
 * reason `company_full`, oldest first in line. Someone rejected in Review
 * gives up their place.
 */
import { MAX_CONTACTS_PER_COMPANY, NEW_PEOPLE_MAX } from "@ce/core/constants";
import {
  and,
  angleReviews,
  angles,
  asc,
  companies,
  contacts,
  enrollments,
  eq,
  fitScores,
  inArray,
  inJsonList,
  isNull,
  ne,
  not,
  or,
  researchBriefs,
  type Row,
  type ScopedRepository,
} from "@ce/db";
import { doNotContactLists } from "../../import/dnc.ts";
import { companiesById, fitsOf } from "../store.ts";

export const NEW_PERSON_BLOCKS = Object.freeze(["company_full"] as const);
export type NewPersonBlock = (typeof NEW_PERSON_BLOCKS)[number];

export interface NewPerson {
  readonly contact: Row<typeof contacts>;
  readonly company: Row<typeof companies>;
  /** The research run their first email is written from. */
  readonly runId: string;
  /** Why no first email can be written, or null. */
  readonly blocked: NewPersonBlock | null;
}

export interface NewPeople {
  readonly people: readonly NewPerson[];
  /** More people wait than `people` lists. */
  readonly more: boolean;
}

/** A running or waiting enrolment of the contact (the outer query's row), by id or address. */
function beingEmailed(workspace: ScopedRepository) {
  return workspace.exists(
    enrollments,
    and(
      or(eq(enrollments.contactId, contacts.id), eq(enrollments.address, contacts.email)),
      inArray(enrollments.status, ["active", "paused"]),
    ),
  );
}

/** Contacts at companies that fit the persona whose saved run wrote them no angle. */
function newPeopleFilter(workspace: ScopedRepository, personaId: string) {
  return and(
    ne(contacts.status, "closed"),
    workspace.exists(
      companies,
      and(eq(companies.id, contacts.companyId), isNull(companies.archivedAt)),
    ),
    workspace.exists(
      fitScores,
      and(
        eq(fitScores.companyId, contacts.companyId),
        eq(fitScores.personaId, personaId),
        eq(fitScores.status, "accepted"),
        workspace.exists(
          researchBriefs,
          and(
            eq(researchBriefs.companyId, fitScores.companyId),
            eq(researchBriefs.personaId, personaId),
            eq(researchBriefs.runId, fitScores.runId),
            eq(researchBriefs.status, "completed"),
          ),
        ),
        not(
          workspace.exists(
            angles,
            and(eq(angles.contactId, contacts.id), eq(angles.runId, fitScores.runId)),
          ),
        ),
      ),
    ),
    not(beingEmailed(workspace)),
  );
}

/** Who holds a place at each company: a first email from its run not rejected, or a running sequence. */
async function placesTaken(workspace: ScopedRepository, runs: ReadonlyMap<string, string>) {
  const ids = [...runs.keys()];
  const taken = new Map<string, Set<string>>(ids.map((id) => [id, new Set<string>()]));
  if (ids.length === 0) return taken;
  const [written, live] = await Promise.all([
    workspace.select(angles, {
      where: and(
        inJsonList(angles.companyId, ids),
        inJsonList(angles.runId, [...runs.values()]),
        not(
          workspace.exists(
            angleReviews,
            and(
              eq(angleReviews.contactId, angles.contactId),
              eq(angleReviews.runId, angles.runId),
              eq(angleReviews.decision, "rejected"),
            ),
          ),
        ),
      ),
    }),
    workspace.select(enrollments, {
      where: and(
        inJsonList(enrollments.companyId, ids),
        inArray(enrollments.status, ["active", "paused"]),
      ),
    }),
  ]);
  for (const angle of written) taken.get(angle.companyId)?.add(angle.contactId);
  for (const row of live)
    if (row.companyId !== null) taken.get(row.companyId)?.add(row.contactId ?? row.address);
  return taken;
}

/** The persona's new people, oldest first, at most NEW_PEOPLE_MAX. */
export async function newPeopleOf(
  workspace: ScopedRepository,
  personaId: string,
): Promise<NewPeople> {
  const rows = await workspace.select(contacts, {
    where: newPeopleFilter(workspace, personaId),
    orderBy: [asc(contacts.id)],
    limit: NEW_PEOPLE_MAX + 1,
  });
  const listed = rows.slice(0, NEW_PEOPLE_MAX);
  const companyIds = [...new Set(listed.map((row) => row.companyId))];
  const [found, fits] = await Promise.all([
    companiesById(workspace, companyIds),
    fitsOf(workspace, companyIds, personaId),
  ]);
  const company = new Map(found.map((row) => [row.id, row]));
  const runs = new Map(fits.map((fit) => [fit.companyId, fit.runId]));
  const [blocked, taken] = await Promise.all([
    doNotContactLists.blocked(
      workspace,
      found.map((row) => row.domain),
    ),
    placesTaken(workspace, runs),
  ]);
  const people = listed.flatMap((contact): NewPerson[] => {
    const at = company.get(contact.companyId);
    const runId = runs.get(contact.companyId);
    if (at === undefined || runId === undefined || blocked.has(at.domain)) return [];
    const places = taken.get(contact.companyId) ?? new Set<string>();
    if (places.size >= MAX_CONTACTS_PER_COMPANY)
      return [{ contact, company: at, runId, blocked: "company_full" }];
    places.add(contact.id);
    return [{ contact, company: at, runId, blocked: null }];
  });
  return { people, more: rows.length > NEW_PEOPLE_MAX };
}
