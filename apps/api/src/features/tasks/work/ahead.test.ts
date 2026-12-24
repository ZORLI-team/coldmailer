// CR-185: agents do not research or write further ahead than the mailboxes
// can send in the next days: enough emails ready, and the work waits.
import { TASK_EMAILS_AHEAD_MIN } from "@ce/core/constants";
import { angles, eq, tasks } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  companyIn,
  contactWithAngle,
  mailboxFor,
  personaOf,
  researchedIn,
} from "../../review/fixtures/review.ts";
import {
  addTask,
  db,
  team,
  typesFor,
  useTasksApi,
  Worker,
  type As,
} from "../fixtures/tasks-api.ts";

useTasksApi();

const typeId = async (person: As, wanted: string) =>
  (await typesFor(person)).find(({ key }) => key === wanted)?.id ?? "";

/** This many first emails that wait for a decision, one company each. */
async function ready(person: As, many: number): Promise<void> {
  const persona = await personaOf(person);
  for (let at = 0; at < many; at += 1) {
    const companyId = await companyIn(person.workspaceId, { name: `Company ${String(at)}` });
    const runId = await researchedIn(person.workspaceId, companyId, persona.id);
    await contactWithAngle(person.workspaceId, companyId, runId, persona.id);
  }
}

/** A task of a type only the product adds. */
async function productTask(person: As, type: string) {
  const task = await addTask(person);
  await db()
    .forWorkspace(person.workspaceId)
    .update(tasks, { typeId: type }, eq(tasks.id, task.id));
  return task;
}

async function working() {
  const { person } = await team();
  const research = await typeId(person, "research_company");
  const writing = await typeId(person, "write_first_email");
  return { person, research, writing, worker: new Worker(person) };
}

describe("work ahead of sending", () => {
  it("CR-185 research and first emails wait while enough emails are ready, and other work goes on", async () => {
    const { person, research, writing, worker } = await working();
    await ready(person, TASK_EMAILS_AHEAD_MIN);
    await productTask(person, research);
    await productTask(person, writing);
    const held = await worker.ask();
    expect(held.code).toBe("task.none_ready");
    expect(held.message).toContain("Enough first emails are ready for the next 3 days");
    const other = await addTask(person);
    expect((await worker.take()).id).toBe(other.id);
  });

  it("CR-185 fewer ready ones leave room for writing, and research waits for that writing", async () => {
    const { person, research, writing, worker } = await working();
    await ready(person, TASK_EMAILS_AHEAD_MIN - 1);
    const company = await productTask(person, research);
    const email = await productTask(person, writing);
    expect((await worker.take()).id).toBe(email.id);
    expect((await new Worker(person).ask()).code).toBe("task.none_ready");
    // A decision, or an email gone, makes room.
    await db().forWorkspace(person.workspaceId).delete(angles, eq(angles.status, "ready"));
    expect((await new Worker(person).take()).id).toBe(company.id);
  });

  it("CR-185 mailboxes that can send more ask for more", async () => {
    const { person, research, worker } = await working();
    await ready(person, TASK_EMAILS_AHEAD_MIN);
    const company = await productTask(person, research);
    expect((await worker.ask()).code).toBe("task.none_ready");
    await mailboxFor(person);
    expect((await worker.take()).id).toBe(company.id);
  });
});
