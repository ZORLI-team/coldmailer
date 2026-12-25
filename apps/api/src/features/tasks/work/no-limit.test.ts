// CR-187: any number of first emails may wait in Review. Agents go on with
// research and writing however many are ready (CR-185 paused them at 20).
import { eq, tasks } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  companyIn,
  contactWithAngle,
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

/** More than CR-185 let wait (20) with no mailbox connected. */
const MANY = 25;

describe("work with many emails ready", () => {
  it("CR-187 first emails and research are given out however many emails wait in Review", async () => {
    const { person, research, writing, worker } = await working();
    await ready(person, MANY);
    const company = await productTask(person, research);
    const email = await productTask(person, writing);
    const taken = [(await worker.take()).id, (await new Worker(person).take()).id];
    expect(taken.sort()).toEqual([company.id, email.id].sort());
  });
});
