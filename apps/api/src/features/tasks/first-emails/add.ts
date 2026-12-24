/**
 * Adding the tasks to write first emails (CR-185): one for each person of a
 * company that fits, at most MAX_CONTACTS_PER_COMPANY, once its research is
 * saved, or for someone added later. A person who has the run's email, or
 * whose task is there, gets no other.
 */
import { MAX_CONTACTS_PER_COMPANY } from "@ce/core/constants";
import { WRITE_FIRST_EMAIL } from "@ce/core/tasks";
import { and, asc, companies, contacts, eq, inJsonList, ne } from "@ce/db";
import { angleFor } from "../../angles/index.ts";
import type { TaskContext } from "../context.ts";
import { createTask } from "../create.ts";
import { PRODUCT, type ResearchRun } from "../research/add.ts";
import { planOf } from "./plan.ts";

/** Asks for the emails of these people, or of the company's first ones; answers how many tasks were added. */
export async function askForFirstEmails(
  context: TaskContext,
  { companyId, runId }: ResearchRun,
  only?: readonly string[],
): Promise<number> {
  const { repository } = context;
  if ((await planOf(context, { companyId, runId })) === null) return 0;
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
  let added = 0;
  for (const person of people) {
    if ((await angleFor(repository, person.id, runId)) !== null) continue;
    const who = person.name ?? person.title ?? "someone";
    const { existing } = await createTask(
      context,
      PRODUCT,
      {
        type: WRITE_FIRST_EMAIL,
        title: `Write to ${who} at ${name}`,
        details: `Write the first email to ${who} at ${name} (${company.domain}). The material has the rules, the offer and what research found.`,
        companyId,
        contactId: person.id,
        runId,
        cause: `${runId}:${person.id}`,
      },
      { by: "product" },
    );
    if (!existing) added += 1;
  }
  return added;
}
