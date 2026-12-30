/**
 * Adding the tasks to write first emails (CR-185): one for each person of a
 * company that fits who suits the persona (CR-256), best match first and at
 * most MAX_CONTACTS_PER_COMPANY, once its research is saved, or for someone
 * added later. A person who has the run's email, or
 * whose task is there, gets no other.
 */
import {
  CONTACT_EMAILS_PAGE_SIZE,
  MAX_CONTACTS_PER_COMPANY,
  TASK_FIELDS_MAX,
} from "@ce/core/constants";
import { firstEmailForm, formWithFollowUps, WRITE_FIRST_EMAIL } from "@ce/core/tasks";
import {
  and,
  asc,
  companies,
  contacts,
  eq,
  inJsonList,
  ne,
  personaVersions,
  type Row,
} from "@ce/db";
import { angleFor } from "../../angles/index.ts";
import { knownRank, targetsOf } from "../../contacts/index.ts";
import type { TaskContext } from "../context.ts";
import { createTask } from "../create.ts";
import { PRODUCT, type ResearchRun } from "../research/add.ts";
import type { Brief } from "../research/asks.ts";
import { typeOf } from "../types/store.ts";
import { followUpsWanted, planOf } from "./plan.ts";

export interface Asking {
  /** The people to write to; left out, those who suit the persona. */
  readonly only?: readonly string[];
  /** Why a person sent their emails back; they are written again. */
  readonly sentBack?: string;
}

/** The form with the follow-ups the campaign wants written (CR-197); null leaves the type's own. */
async function formFor(context: TaskContext, brief: Brief) {
  const followUps = await followUpsWanted(context, brief);
  if (followUps.length === 0) return null;
  const { runtime, repository } = context;
  const { content } = await typeOf({ db: runtime.db, repository }, WRITE_FIRST_EMAIL);
  const fields = formWithFollowUps(content.fields, followUps);
  // More fields than one result may carry could never be sent.
  return firstEmailForm(fields).length > TASK_FIELDS_MAX ? null : fields;
}

type Person = Row<typeof contacts>;

/** The company's people who suit the persona the run was for, best match first. */
async function suiting(
  { repository }: Pick<TaskContext, "repository">,
  {
    companyId,
    personaId,
    personaVersion,
  }: Pick<Brief, "companyId" | "personaId" | "personaVersion">,
): Promise<Person[]> {
  const [people, [version]] = await Promise.all([
    repository.select(contacts, {
      where: and(eq(contacts.companyId, companyId), ne(contacts.status, "closed")),
      orderBy: [asc(contacts.id)],
      limit: CONTACT_EMAILS_PAGE_SIZE,
    }),
    repository.select(personaVersions, {
      where: and(
        eq(personaVersions.personaId, personaId),
        eq(personaVersions.version, personaVersion),
      ),
      limit: 1,
    }),
  ]);
  if (version === undefined) return [];
  const persona = targetsOf(version);
  return people
    .flatMap((person) => {
      const rank = knownRank(person, persona);
      return rank === null ? [] : [{ person, rank }];
    })
    .sort((a, b) => a.rank - b.rank)
    .slice(0, MAX_CONTACTS_PER_COMPANY)
    .map(({ person }) => person);
}

/** Asks for the emails of these people, or of those who suit the persona; answers how many tasks were added. */
export async function askForFirstEmails(
  context: TaskContext,
  { companyId, runId }: ResearchRun,
  { only, sentBack }: Asking = {},
): Promise<number> {
  const { repository } = context;
  const planned = await planOf(context, { companyId, runId });
  if (planned === null) return 0;
  const [people, [company]] = await Promise.all([
    only === undefined
      ? suiting(context, planned.brief)
      : repository.select(contacts, {
          where: and(
            eq(contacts.companyId, companyId),
            ne(contacts.status, "closed"),
            inJsonList(contacts.id, only),
          ),
          orderBy: [asc(contacts.id)],
          limit: MAX_CONTACTS_PER_COMPANY,
        }),
    repository.select(companies, { where: eq(companies.id, companyId), limit: 1 }),
  ]);
  if (company === undefined) return 0;
  const name = company.name ?? company.domain;
  const fields = await formFor(context, planned.brief);
  let added = 0;
  for (const person of people) {
    if (sentBack === undefined && (await angleFor(repository, person.id, runId)) !== null) continue;
    const who = person.name ?? person.title ?? "someone";
    const { existing } = await createTask(
      context,
      PRODUCT,
      {
        type: WRITE_FIRST_EMAIL,
        title: `Write to ${who} at ${name}`,
        details: [
          `Write the first email to ${who} at ${name} (${company.domain}). The material has the rules, the offer and what research found.`,
          ...(sentBack === undefined
            ? []
            : [
                `A person sent back the first one, with others like it. What to change: ${sentBack}`,
              ]),
        ].join("\n\n"),
        ...(fields === null ? {} : { fields }),
        companyId,
        contactId: person.id,
        runId,
        cause: `${runId}:${person.id}`,
        again: sentBack !== undefined,
      },
      { by: "product" },
    );
    if (!existing) added += 1;
  }
  return added;
}
