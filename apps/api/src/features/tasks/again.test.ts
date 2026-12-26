// CR-221: a task that is given out, sent back or opened a second time starts
// clean, and an agent that gets nothing hears the true reason.
import { MS_PER_DAY } from "@ce/core/time";
import { describe, expect, it } from "vitest";
import {
  addTask,
  ANSWER,
  answerOf,
  clock,
  decide,
  field,
  minute,
  readTask,
  send,
  team,
  typesFor,
  useTasksApi,
  Worker,
  type As,
} from "./fixtures/tasks-api.ts";

useTasksApi();

interface Agents {
  items: { id: string; sentBackToday: number }[];
}
const sentBack = async (person: As, id: string | undefined) =>
  (await answerOf<Agents>(send("GET", "/v1/task-agents", person))).items.find(
    (agent) => agent.id === id,
  )?.sentBackToday;

/** A result that waits for a person, and who sent it. */
async function handedIn(person: As, over: Record<string, unknown> = {}) {
  const { id } = await addTask(person, { forProspect: true, ...over });
  const worker = new Worker(person);
  await worker.result(await worker.take(), [ANSWER]);
  return { id, worker };
}

describe("a task given out again", () => {
  it("CR-221 gives the next agent all its tries", async () => {
    const { person } = await team();
    const form = [field("size", { kind: "number" })];
    await addTask(person, { fields: form });
    const wrong = [{ name: "size", value: "many" }];
    const first = new Worker(person);
    const task = await first.take();
    await first.result(task, wrong);
    await first.result(task, wrong);
    await first.giveBack(task, "cannot_do");
    const next = new Worker(person);
    expect((await next.result(await next.take(), wrong)).code).toBe("task.result_needs_fixing");
  });

  it("CR-221 counts what a person sent back or refused against the agent that made it", async () => {
    const { person } = await team();
    const { id, worker } = await handedIn(person);
    expect(await sentBack(person, worker.id)).toBe(0);
    await decide(person, id, "ask_changes", "Name the year.");
    expect(await sentBack(person, worker.id)).toBe(1);
    const other = new Worker(person);
    await other.result(await other.take(), [ANSWER]);
    await decide(person, id, "reject", "Wrong company.");
    expect([await sentBack(person, worker.id), await sentBack(person, other.id)]).toEqual([1, 1]);
  });

  it("CR-221 is not finished any more once a person opens it again", async () => {
    const { person } = await team();
    const { id } = await handedIn(person);
    await decide(person, id, "reject", "Wrong company.");
    expect((await readTask(person, id)).finishedAt).not.toBeNull();
    await decide(person, id, "reopen", "Once more.");
    expect(await readTask(person, id)).toMatchObject({ status: "open", finishedAt: null });
  });
});

describe("an agent that gets nothing", () => {
  it("CR-221 hears that it holds enough when only a larger task is left", async () => {
    const { person } = await team();
    await addTask(person);
    const worker = new Worker(person);
    await worker.take();
    await addTask(person, { type: "make_something" });
    expect((await worker.ask()).code).toBe("task.too_many_held");
  });

  it("CR-221 hears whether the tasks left are its own, given back, or of another type", async () => {
    const { person } = await team();
    await addTask(person);
    const worker = new Worker(person);
    const task = await worker.take();
    expect((await worker.ask()).message).toContain("you hold");
    await worker.giveBack(task, "cannot_do");
    expect((await worker.ask()).message).toContain("gave the tasks that are left back");
    const makes = (await typesFor(person)).find(({ key }) => key === "make_something");
    expect((await new Worker(person).ask({ type_ids: [makes?.id] })).message).toContain(
      "other types",
    );
  });
});

describe("a change to a type", () => {
  it("CR-221 leaves a task that was moved up where it is", async () => {
    const { person } = await team();
    const type = (await typesFor(person)).find(({ key }) => key === "look_something_up");
    const change = async (over: Record<string, unknown>) => {
      const now = (await typesFor(person)).find(({ id }) => id === type?.id);
      const body = { version: now?.version, ...over };
      await answerOf(send("PATCH", `/v1/task-types/${type?.id ?? ""}`, person, body));
    };
    await change({ priority: "low" });
    const { id } = await addTask(person);
    clock.advance(30 * MS_PER_DAY);
    await minute();
    const raised = (await readTask(person, id)).priority;
    expect(raised).not.toBe("low");
    await change({ holdMinutes: 45 });
    expect((await readTask(person, id)).priority).toBe(raised);
  });
});
