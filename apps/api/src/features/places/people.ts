/**
 * Everyone the workspace knows and where each stands (CR-204): the people at
 * its companies, newest first, then those someone enrolled by address alone,
 * who are at no company. `personPlace` decides the place; here a page of
 * people gets what goes with it: the company, the campaign, when the next
 * email is due, and why in the words of whoever decided.
 */
import { PEOPLE_PAGE_SIZE } from "@ce/core/constants";
import { placeOf, type PersonStage } from "@ce/core/places";
import { skipIn } from "@ce/core/tasks";
import {
  and,
  angles,
  campaigns,
  companies,
  contacts,
  containsAny,
  desc,
  enrolledPlace,
  enrolledStranger,
  enrollments,
  eq,
  fitScores,
  inJsonList,
  isNotNull,
  lt,
  ne,
  or,
  personPlace,
  placeIsAt,
  tasks,
  type Row,
  type ScopedRepository,
} from "@ce/db";
import type { EventRuntime } from "../../events/runtime.ts";
import { visiblePersonaIdsIn, type PersonaViewer } from "../personas/visible.ts";
import { enrollmentsWithLook } from "../sequences/http/views.ts";

type EnrollmentRow = Row<typeof enrollments>;
type ContactRow = Row<typeof contacts>;

export interface PeopleQuery {
  readonly stage?: PersonStage | undefined;
  readonly companyId?: string | undefined;
  /** Part of a name, address or company. */
  readonly search?: string | undefined;
  /** The id of the last person of the page before: `ct_`, or `enr_` for someone enrolled by address. */
  readonly before?: string | undefined;
}

export interface PersonPlace {
  readonly id: string;
  readonly contactId: string | null;
  readonly name: string | null;
  readonly title: string | null;
  readonly email: string | null;
  readonly companyId: string | null;
  readonly companyName: string | null;
  readonly stage: PersonStage;
  readonly reason: string | null;
  readonly detail: string | null;
  readonly nextAt: number | null;
  readonly enrollmentId: string | null;
  readonly campaignId: string | null;
  readonly campaignName: string | null;
  readonly taskId: string | null;
  readonly needsALook: boolean;
}

interface Placed {
  readonly id: string;
  readonly place: string;
}

const STRANGER = "enr_";

async function contactPage(
  workspace: ScopedRepository,
  { stage, companyId, search, before }: PeopleQuery,
  limit: number,
): Promise<Placed[]> {
  const place = personPlace();
  return await workspace.aggregate(
    contacts,
    { id: contacts.id, place },
    {
      where: and(
        before === undefined ? undefined : lt(contacts.id, before),
        companyId === undefined ? undefined : eq(contacts.companyId, companyId),
        search === undefined
          ? undefined
          : or(
              containsAny(contacts.name, [search]),
              containsAny(contacts.email, [search]),
              workspace.exists(
                companies,
                and(
                  eq(companies.id, contacts.companyId),
                  or(
                    containsAny(companies.name, [search]),
                    containsAny(companies.domain, [search]),
                  ),
                ),
              ),
            ),
        stage === undefined ? undefined : placeIsAt(place, stage),
      ),
      groupBy: [contacts.id],
      orderBy: [desc(contacts.id)],
      limit,
    },
  );
}

async function strangerPage(
  workspace: ScopedRepository,
  { stage, search, before }: PeopleQuery,
  limit: number,
): Promise<Placed[]> {
  const place = enrolledPlace();
  return await workspace.aggregate(
    enrollments,
    { id: enrollments.id, place },
    {
      where: and(
        enrolledStranger(),
        before === undefined ? undefined : lt(enrollments.id, before),
        search === undefined
          ? undefined
          : or(containsAny(enrollments.name, [search]), containsAny(enrollments.address, [search])),
        stage === undefined ? undefined : placeIsAt(place, stage),
      ),
      groupBy: [enrollments.id],
      orderBy: [desc(enrollments.id)],
      limit,
    },
  );
}

async function placedPage(workspace: ScopedRepository, query: PeopleQuery): Promise<Placed[]> {
  const limit = PEOPLE_PAGE_SIZE + 1;
  const strangersOnly = query.before?.startsWith(STRANGER) === true;
  const known = strangersOnly ? [] : await contactPage(workspace, query, limit);
  // Someone enrolled by address alone is at no company.
  if (known.length === limit || query.companyId !== undefined) return known;
  const before = strangersOnly ? query.before : undefined;
  return [...known, ...(await strangerPage(workspace, { ...query, before }, limit - known.length))];
}

const LIVE: readonly string[] = ["active", "paused"];

/** The enrolment that says where each person is: the running one, else the newest. */
async function enrolmentsOf(workspace: ScopedRepository, people: readonly ContactRow[]) {
  const addresses = people.flatMap(({ email }) => (email === null ? [] : [email]));
  const rows = await workspace.select(enrollments, {
    where: or(
      inJsonList(
        enrollments.contactId,
        people.map(({ id }) => id),
      ),
      inJsonList(enrollments.address, addresses),
    ),
    orderBy: [desc(enrollments.id)],
  });
  return (person: ContactRow): EnrollmentRow | null => {
    const own = rows.filter((row) => row.contactId === person.id || row.address === person.email);
    return own.find((row) => LIVE.includes(row.status)) ?? own[0] ?? null;
  };
}

/** The newest task that wrote or writes each person's first email. */
async function writingOf(workspace: ScopedRepository, ids: readonly string[]) {
  const rows = await workspace.select(tasks, {
    where: and(inJsonList(tasks.contactId, ids), isNotNull(tasks.runId)),
    orderBy: [desc(tasks.id)],
  });
  return (contactId: string) => rows.find((row) => row.contactId === contactId) ?? null;
}

/** The persona of each person's newest first email, when the member may not see it. */
async function privateEmails(
  runtime: EventRuntime,
  member: PersonaViewer,
  ids: readonly string[],
): Promise<ReadonlySet<string>> {
  const newest = new Map<string, string>();
  for (const { contactId, personaId } of await runtime.db
    .forWorkspace(member.workspaceId)
    .select(angles, {
      where: inJsonList(angles.contactId, ids),
      orderBy: [desc(angles.writtenAt)],
    }))
    if (!newest.has(contactId)) newest.set(contactId, personaId);
  const visible = await visiblePersonaIdsIn(runtime.db, member, [...newest.values()]);
  return new Set([...newest].flatMap(([id, persona]) => (visible.has(persona) ? [] : [id])));
}

/** The stages an enrolment decides. */
const SEQUENCED: ReadonlySet<PersonStage> = new Set([
  "queued",
  "in_sequence",
  "paused",
  "replied",
  "finished",
  "stopped",
]);

/** Why nobody writes to them, in the words of the agent or the rule that decided it. */
function whyLeftOut(
  reason: string | null,
  task: Row<typeof tasks> | null,
  person: ContactRow | undefined,
  fits: readonly Row<typeof fitScores>[],
): string | null {
  if (reason === "no_reason") return task === null ? null : skipIn(task.answers);
  if (reason !== "not_a_fit") return null;
  return fits.find((fit) => fit.companyId === person?.companyId)?.reason ?? null;
}

export async function peoplePage(
  runtime: EventRuntime,
  member: PersonaViewer,
  query: PeopleQuery,
): Promise<{ items: PersonPlace[]; next: string | null }> {
  const workspace = runtime.db.forWorkspace(member.workspaceId);
  const placed = await placedPage(workspace, query);
  const page = placed.slice(0, PEOPLE_PAGE_SIZE);
  const ids = page.map(({ id }) => id);
  const [people, strangers] = await Promise.all([
    workspace.select(contacts, { where: inJsonList(contacts.id, ids) }),
    workspace.select(enrollments, { where: inJsonList(enrollments.id, ids) }),
  ]);
  const companyIds = [...new Set(people.map(({ companyId }) => companyId))];
  const [enrolmentOf, taskOf, hidden, firms, fits] = await Promise.all([
    enrolmentsOf(workspace, people),
    writingOf(workspace, ids),
    privateEmails(runtime, member, ids),
    workspace.select(companies, { where: inJsonList(companies.id, companyIds) }),
    workspace.select(fitScores, {
      where: and(inJsonList(fitScores.companyId, companyIds), eq(fitScores.status, "rejected")),
      orderBy: [desc(fitScores.scoredAt)],
    }),
  ]);
  const enrolled = new Map<string, EnrollmentRow>(strangers.map((row) => [row.id, row]));
  for (const person of people) {
    const row = enrolmentOf(person);
    if (row !== null) enrolled.set(person.id, row);
  }
  const rows = [...enrolled.values()];
  const [viewOf, running] = await Promise.all([
    enrollmentsWithLook(runtime, member.workspaceId, rows),
    workspace.select(campaigns, {
      where: and(
        inJsonList(campaigns.sequenceId, [...new Set(rows.map(({ sequenceId }) => sequenceId))]),
        ne(campaigns.status, "archived"),
      ),
    }),
  ]);
  const person = new Map(people.map((row) => [row.id, row]));
  const firm = new Map(firms.map((row) => [row.id, row]));
  const items = page.map(({ id, place }): PersonPlace => {
    const { stage, reason } = placeOf<PersonStage>(place);
    const known = person.get(id);
    const row = enrolled.get(id) ?? null;
    const company = firm.get(known?.companyId ?? "");
    const task = taskOf(id);
    // What an enrolment did not decide has no campaign and no next email.
    const view = row === null || !SEQUENCED.has(stage) ? null : viewOf(row);
    const campaign = running.find((each) => each.sequenceId === view?.sequenceId);
    const why = whyLeftOut(reason, task, known, fits);
    return {
      id,
      contactId: known?.id ?? null,
      name: known === undefined ? (row?.name ?? null) : known.name,
      title: known?.title ?? null,
      email: known === undefined ? (row?.address ?? null) : known.email,
      companyId: company?.id ?? null,
      companyName: company === undefined ? null : (company.name ?? company.domain),
      stage,
      reason: stage === "in_review" && hidden.has(id) ? "private_persona" : reason,
      detail: why,
      nextAt: view?.nextAt ?? null,
      enrollmentId: view?.id ?? null,
      campaignId: campaign?.id ?? null,
      campaignName: campaign?.name ?? null,
      taskId: stage === "writing" || why !== null ? (task?.id ?? null) : null,
      needsALook: view?.needsALook ?? false,
    };
  });
  return {
    items,
    next: placed.length > PEOPLE_PAGE_SIZE ? (page.at(-1)?.id ?? null) : null,
  };
}
