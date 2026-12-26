/**
 * Everyone the workspace knows and where each stands (CR-204): the people at
 * its companies, newest first, then those someone enrolled by address alone,
 * who are at no company. `personPlace` decides the place; here a page of
 * people gets what goes with it: the company, the campaign, when the next
 * email is due, and why in the words of whoever decided.
 */
import { placeOf, type PersonStage } from "@ce/core/places";
import { skipIn } from "@ce/core/tasks";
import {
  and,
  angles,
  campaigns,
  companies,
  contacts,
  desc,
  enrollments,
  eq,
  fitScores,
  inJsonList,
  isNotNull,
  or,
  tasks,
  type Row,
  type ScopedRepository,
} from "@ce/db";
import type { EventRuntime } from "../../events/runtime.ts";
import { visiblePersonaIdsIn, type PersonaViewer } from "../personas/visible.ts";
import { campaignThatMade } from "../sequences/campaign-window.ts";
import { enrollmentsWithLook } from "../sequences/http/views.ts";
import { type ListRead, type Page } from "../../http/lists/index.ts";
import { placedPage, type PeopleQuery, type Placed } from "./people-page.ts";
import { freshPlaces } from "./refresh.ts";

type EnrollmentRow = Row<typeof enrollments>;
type ContactRow = Row<typeof contacts>;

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
  /** The one their emails go out in: the enrolment's, else the contact's. */
  readonly timeZone: string | null;
  readonly enrollmentId: string | null;
  /** The sequence that emails them, in a campaign or not (CR-226). */
  readonly sequenceId: string | null;
  readonly campaignId: string | null;
  readonly campaignName: string | null;
  readonly taskId: string | null;
  readonly needsALook: boolean;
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
  read: ListRead<string>,
): Promise<{ items: PersonPlace[] } & Omit<Page<Placed, string>, "rows">> {
  const workspace = runtime.db.forWorkspace(member.workspaceId);
  await freshPlaces(runtime.db, member.workspaceId);
  const { rows: page, ...next } = read.pageOf(await placedPage(workspace, query, read));
  const ids = page.map(({ id }) => id);
  const [people, strangers] = await Promise.all([
    workspace.select(contacts, { where: inJsonList(contacts.id, ids) }),
    workspace.select(enrollments, { where: inJsonList(enrollments.id, ids) }),
  ]);
  const companyIds = [...new Set(people.map(({ companyId }) => companyId))];
  const [enrolmentOf, taskOf, hidden, firms, fits] = await Promise.all([
    enrolmentsOf(workspace, people),
    writingOf(workspace, read.wants("detail", "taskId") ? ids : []),
    privateEmails(runtime, member, read.wants("reason") ? ids : []),
    read.wants("companyId", "companyName")
      ? workspace.select(companies, { where: inJsonList(companies.id, companyIds) })
      : [],
    read.wants("detail", "taskId")
      ? workspace.select(fitScores, {
          where: and(inJsonList(fitScores.companyId, companyIds), eq(fitScores.status, "rejected")),
          orderBy: [desc(fitScores.scoredAt)],
        })
      : [],
  ]);
  const enrolled = new Map<string, EnrollmentRow>(strangers.map((row) => [row.id, row]));
  for (const person of people) {
    const row = enrolmentOf(person);
    if (row !== null) enrolled.set(person.id, row);
  }
  const rows = [...enrolled.values()];
  const [viewOf, using] = await Promise.all([
    enrollmentsWithLook(runtime, member.workspaceId, rows),
    workspace.select(campaigns, {
      where: inJsonList(campaigns.sequenceId, [
        ...new Set(rows.map(({ sequenceId }) => sequenceId)),
      ]),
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
    const campaign = view === null || row === null ? null : campaignThatMade(using, row);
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
      timeZone: view?.timeZone ?? known?.timeZone ?? null,
      enrollmentId: view?.id ?? null,
      sequenceId: view?.sequenceId ?? null,
      campaignId: campaign?.id ?? null,
      campaignName: campaign?.name ?? null,
      taskId: stage === "writing" || why !== null ? (task?.id ?? null) : null,
      needsALook: view?.needsALook ?? false,
    };
  });
  return { items: read.trim(items), ...next };
}
