/**
 * Adding the tasks to write first emails (CR-185): one for each person of a
 * company that fits, at most MAX_CONTACTS_PER_COMPANY, once its research is
 * saved, or for someone added later. A person who has the run's email, or
 * whose task is there, gets no other.
 */
import { MAX_CONTACTS_PER_COMPANY, TASK_FIELDS_MAX } from "@ce/core/constants";
import { firstEmailForm, formWithFollowUps, WRITE_FIRST_EMAIL } from "@ce/core/tasks";
import { and, asc, companies, contacts, eq, inJsonList, ne } from "@ce/db";
import { angleFor } from "../../angles/index.ts";
import type { TaskContext } from "../context.ts";
import { createTask } from "../create.ts";
import { PRODUCT, type ResearchRun } from "../research/add.ts";
import { typeOf } from "../types/store.ts";
import { followUpsWanted, planOf } from "./plan.ts";

export interface Asking {
  /** The people to write to; left out, the company's first ones. */
  readonly only?: readonly string[];
  /** Why a person sent their emails back; they are written again. */
  readonly sentBack?: string;
}

/** The form with the follow-ups the campaign wants written (CR-197); null leaves the type's own. */
async function formFor(
  context: TaskContext,
  brief: NonNullable<Awaited<ReturnType<typeof planOf>>>["brief"],
) {
  const followUps = await followUpsWanted(context, brief);
  if (followUps.length === 0) return null;
  const { runtime, repository } = context;
  const { content } = await typeOf({ db: runtime.db, repository }, WRITE_FIRST_EMAIL);
  const fields = formWithFollowUps(content.fields, followUps);
  // More fields than one result may carry could never be sent.
  return firstEmailForm(fields).length > TASK_FIELDS_MAX ? null : fields;
}

/** Asks for the emails of these people, or of the company's first ones; answers how many tasks were added. */
export async function askForFirstEmails(
  context: TaskContext,
  { companyId, runId }: ResearchRun,
  { only, sentBack }: Asking = {},
): Promise<number> {
  const { repository } = context;
  const planned = await planOf(context, { companyId, runId });
  if (planned === null) return 0;
  const [people, [company]] = await Promise.all([
    repository.select(contacts, {
      where: and(
        eq(contacts.companyId, companyId),
        ne(contacts.status, "closed"),
        only === undefined ? undefined : inJsonList(contacts.id, only),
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
