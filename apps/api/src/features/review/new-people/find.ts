/**
 * People added to a company after it was researched for a persona (CR-175):
 * the company fits, its research is saved, and the run wrote them no first
 * email, so nothing would ever bring them to Review. Left out: people a
 * sequence is emailing, contacts a reply closed, archived companies and
 * companies on the do-not-contact list. A company takes
 * MAX_CONTACTS_PER_COMPANY people; the ones over that are listed with the
 * reason `company_full`, oldest first in line, and one an agent chose not
 * to write to as `skipped`, and one whose email is being written as
 * `writing` (CR-222), who holds a place too. Someone whose job title the persona
 * does not look for is `other_role`, and holds none (CR-256). Someone rejected in Review
 * gives up theirs.
 */
import { MAX_CONTACTS_PER_COMPANY, NEW_PEOPLE_MAX, NEW_PEOPLE_READS_MAX } from "@ce/core/constants";
import { skipIn, UNFINISHED_TASK_STATUSES } from "@ce/core/tasks";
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
  gt,
  inArray,
  inJsonList,
  isNotNull,
  isNull,
  ne,
  not,
  researchBriefs,
  tasks,
  type Row,
  type ScopedRepository,
} from "@ce/db";
import { knownRank, type PersonaTargets } from "../../contacts/index.ts";
import { doNotContactLists } from "../../import/dnc.ts";
import { contactBeingEmailed } from "../live.ts";
import { companiesById, fitsOf } from "../store.ts";

export const NEW_PERSON_BLOCKS = Object.freeze([
  "company_full",
  "skipped",
  "writing",
  "other_role",
] as const);
export type NewPersonBlock = (typeof NEW_PERSON_BLOCKS)[number];

export interface NewPerson {
  readonly contact: Row<typeof contacts>;
  readonly company: Row<typeof companies>;
  /** The research run their first email is written from. */
  readonly runId: string;
  /** Why no first email can be written, or null. */
  readonly blocked: NewPersonBlock | null;
  /** Why an agent would not write to them, in its words, when `skipped`. */
  readonly why: string | null;
}

export interface NewPeople {
  readonly people: readonly NewPerson[];
  /** More people wait than `people` lists. */
  readonly more: boolean;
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
    not(contactBeingEmailed(workspace)),
  );
}

/** Who holds a place at each company: a first email from its run not rejected, or a running sequence. */
async function placesTaken(workspace: ScopedRepository, runs: ReadonlyMap<string, string>) {
  const ids = [...runs.keys()];
  const taken = new Map<string, Set<string>>(ids.map((id) => [id, new Set<string>()]));
  if (ids.length === 0) return taken;
  const [written, live, asked] = await Promise.all([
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
    workspace.select(tasks, {
      where: and(
        inJsonList(tasks.runId, [...runs.values()]),
        isNotNull(tasks.contactId),
        inArray(tasks.status, [...UNFINISHED_TASK_STATUSES]),
      ),
    }),
  ]);
  for (const { companyId, contactId } of asked)
    if (companyId !== null && contactId !== null) taken.get(companyId)?.add(contactId);
  for (const angle of written) taken.get(angle.companyId)?.add(angle.contactId);
  for (const row of live)
    if (row.companyId !== null) taken.get(row.companyId)?.add(row.contactId ?? row.address);
  return taken;
}

type Asked = Pick<NewPerson, "blocked" | "why">;

/** Whose first email an agent has to write, or chose not to and why, by `<contact>:<run>`. */
async function askedAmong(workspace: ScopedRepository, contactIds: readonly string[]) {
  if (contactIds.length === 0) return new Map<string, Asked>();
  const rows = await workspace.select(tasks, {
    where: and(
      inJsonList(tasks.contactId, contactIds),
      isNotNull(tasks.runId),
      inArray(tasks.status, ["done", ...UNFINISHED_TASK_STATUSES]),
    ),
    orderBy: [asc(tasks.finishedAt)],
  });
  return new Map(
    rows.flatMap(({ contactId, runId, status, answers }): [string, Asked][] => {
      const key = `${contactId ?? ""}:${runId ?? ""}`;
      if (status !== "done") return [[key, { blocked: "writing", why: null }]];
      const why = skipIn(answers);
      return why === null ? [] : [[key, { blocked: "skipped", why }]];
    }),
  );
}

type Taken = Map<string, Set<string>>;

/** The persona people are judged for. */
export interface JudgedPersona extends PersonaTargets {
  readonly id: string;
}

/** These contacts with why each may get no first email; each who may takes a place in `taken`. */
async function judged(
  workspace: ScopedRepository,
  persona: JudgedPersona,
  listed: readonly Row<typeof contacts>[],
  taken: Taken,
): Promise<NewPerson[]> {
  const companyIds = [...new Set(listed.map((row) => row.companyId))];
  const [found, fits, asked] = await Promise.all([
    companiesById(workspace, companyIds),
    fitsOf(workspace, companyIds, persona.id),
    askedAmong(
      workspace,
      listed.map(({ id }) => id),
    ),
  ]);
  const company = new Map(found.map((row) => [row.id, row]));
  const runs = new Map(fits.map((fit) => [fit.companyId, fit.runId]));
  const fresh = new Map([...runs].filter(([id]) => !taken.has(id)));
  const [blocked, places] = await Promise.all([
    doNotContactLists.blocked(
      workspace,
      found.map((row) => row.domain),
    ),
    placesTaken(workspace, fresh),
  ]);
  for (const [id, held] of places) taken.set(id, held);
  return listed.flatMap((contact): NewPerson[] => {
    const at = company.get(contact.companyId);
    const runId = runs.get(contact.companyId);
    if (at === undefined || runId === undefined || blocked.has(at.domain)) return [];
    const person = { contact, company: at, runId, why: null };
    const already = asked.get(`${contact.id}:${runId}`);
    if (already !== undefined) return [{ ...person, ...already }];
    if (knownRank(contact, persona) === null) return [{ ...person, blocked: "other_role" }];
    const held = taken.get(contact.companyId) ?? new Set<string>();
    if (held.size >= MAX_CONTACTS_PER_COMPANY) return [{ ...person, blocked: "company_full" }];
    held.add(contact.id);
    return [{ ...person, blocked: null }];
  });
}

/**
 * The persona's new people, oldest first: at most NEW_PEOPLE_MAX who may be
 * written to, and as many who may not. It reads on past those who may not,
 * NEW_PEOPLE_READS_MAX times, so they hide nobody (CR-222). `only` names the
 * people to look at.
 */
export async function newPeopleOf(
  workspace: ScopedRepository,
  persona: JudgedPersona,
  only?: readonly string[],
): Promise<NewPeople> {
  const free: NewPerson[] = [];
  const blocked: NewPerson[] = [];
  const taken: Taken = new Map();
  let after: string | null = null;
  let more = true;
  for (
    let read = 0;
    more && free.length < NEW_PEOPLE_MAX && read < NEW_PEOPLE_READS_MAX;
    read += 1
  ) {
    const rows: Row<typeof contacts>[] = await workspace.select(contacts, {
      where: and(
        newPeopleFilter(workspace, persona.id),
        after === null ? undefined : gt(contacts.id, after),
        only === undefined
          ? undefined
          : inArray(
              contacts.companyId,
              workspace.values(contacts, contacts.companyId, inJsonList(contacts.id, only)),
            ),
      ),
      orderBy: [asc(contacts.id)],
      limit: NEW_PEOPLE_MAX + 1,
    });
    more = rows.length > NEW_PEOPLE_MAX;
    const listed = rows.slice(0, NEW_PEOPLE_MAX);
    after = listed.at(-1)?.id ?? null;
    // Colleagues of the people named are looked at too: they may be before them in line.
    const people = await judged(workspace, persona, listed, taken);
    for (const person of people.filter(({ contact }) => only?.includes(contact.id) ?? true))
      (person.blocked === null ? free : blocked).push(person);
  }
  const people = [...free.slice(0, NEW_PEOPLE_MAX), ...blocked.slice(0, NEW_PEOPLE_MAX)];
  return {
    people: people.sort((one, other) => (one.contact.id < other.contact.id ? -1 : 1)),
    more: more || free.length > NEW_PEOPLE_MAX,
  };
}
