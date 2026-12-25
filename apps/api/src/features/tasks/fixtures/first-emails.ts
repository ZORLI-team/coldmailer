/** First emails as tasks (CR-185), over research's harness: a company that fits, with people to write to. */
import type { Id } from "@ce/core/ids";
import { angles, asc } from "@ce/db";
import { expect } from "vitest";
import { offerIn } from "../../angles/fixtures/angles.ts";
import { knownPerson } from "../../contacts/fixtures/contacts.ts";
import {
  answers,
  ASKING,
  research,
  researchedAs,
  settle,
  study,
  taskRows,
  type Study,
} from "./research.ts";
import { takeWork } from "./replies.ts";
import { db, typesFor, type As } from "./tasks-api.ts";

export const DANIEL = { name: "Daniel Okafor", email: null, title: "Operations Director" };

export const addPerson = async (
  { workspaceId, companyId }: Study,
  person: { name: string | null; email: string | null; title: string | null } = DANIEL,
): Promise<string> => await knownPerson(workspaceId, companyId, person);

/** A company with an offer to sell it and one person, not researched yet. */
export async function prospect(): Promise<Study & { contactId: string }> {
  const each = await study(ASKING, offerIn);
  return { ...each, contactId: await addPerson(each) };
}

/** The same, researched by an agent, so its first email waits to be written. */
export async function toWriteTo() {
  const each = await prospect();
  const { runId } = await research(each);
  await researchedAs(each, answers(each));
  return { ...each, runId };
}

const EMAIL: Record<string, unknown> = {
  reason: "something_changed",
  doubt: "The new hire may already do this by hand.",
  use_case: "InvoiceBot would send Northwind's monthly invoices by itself.",
  pain: "They hire a Billing Coordinator, so invoicing takes too much time.",
  subject: "Billing at Northwind",
  opener: "I saw that you are hiring a Billing Coordinator.",
  bridge: "Teams like yours often lose hours to invoices each month.",
  ask: "Would it help to see how other studios handle this?",
  facts: [
    {
      claim: "you are hiring a Billing Coordinator",
      about: "prospect",
      label: "E5",
      quote: "Billing Coordinator",
    },
  ],
};

/** What a careful agent writes; `over` replaces a field. */
export const written = (over: Record<string, unknown> = {}) =>
  Object.entries({ ...EMAIL, ...over }).map(([name, value]) => ({ name, value }));

export const anglesIn = async (workspaceId: Id<"ws">) =>
  await db()
    .forWorkspace(workspaceId)
    .select(angles, { orderBy: [asc(angles.contactId)] });

export const emailTasks = async ({ workspaceId }: Pick<Study, "workspaceId">) =>
  (await taskRows(workspaceId)).filter(({ contactId }) => contactId !== null);

/** The person's agent takes the next first email to write. */
export async function takeEmail(person: As) {
  const type = (await typesFor(person)).find(({ key }) => key === "write_first_email");
  return await takeWork(person, [type?.id ?? ""]);
}

/** Takes the next first email and writes it, citing the billing job wherever it is listed. */
export async function writeEmail(
  person: As,
  company: Pick<Study, "workspaceId" | "companyId">,
  over: Record<string, unknown> = {},
) {
  const { worker, task, work } = await takeEmail(person);
  const label = /(E\d+): Now hiring: Billing Coordinator/.exec(work.material ?? "")?.[1];
  const claim = { claim: "you are hiring a Billing Coordinator", about: "prospect" };
  const facts = [{ ...claim, label, quote: "Billing Coordinator" }];
  const outcome = await worker.result(task, written({ facts, ...over }));
  expect(outcome.code, `${outcome.message} ${JSON.stringify(outcome.fields)}`).toBe(
    "task.accepted",
  );
  await settle(company);
  return work;
}
