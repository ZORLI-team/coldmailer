// CR-185: tasks that wait for other tasks. The next one opens when what it
// needs is done, gets the results, and never waits for something that will
// not come.
import { TASK_CHAIN_MAX } from "@ce/core/constants";
import { MS_PER_DAY, MS_PER_MINUTE } from "@ce/core/time";
import { taskLinks } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  addTask,
  ANSWER,
  clock,
  decide,
  minute,
  privateThread,
  readTask,
  refusedWith,
  rowsOf,
  send,
  team,
  useTasksApi,
  Worker,
  type As,
} from "./fixtures/tasks-api.ts";

useTasksApi();

const waitingFor = (person: As, taskIds: string[], over: Record<string, unknown> = {}) =>
  addTask(person, { waitsFor: { taskIds, ...over } });

/** Does the next task, which must be `id`. */
async function finish(person: As, id: string): Promise<void> {
  const worker = new Worker(person);
  const task = await worker.take();
  expect(task.id).toBe(id);
  expect((await worker.result(task, [ANSWER])).code).toBe("task.accepted");
}

const kinds = async (person: As, id: string) =>
  (await readTask(person, id)).history.map(({ kind }) => kind);

describe("tasks that wait for others", () => {
  it("CR-185 holds a task until all it waits for are done, then gives it with their results", async () => {
    const { person } = await team();
    const [one, two] = [await addTask(person), await addTask(person)];
    clock.advance(1);
    const last = await waitingFor(person, [one.id, two.id]);
    expect(last).toMatchObject({
      status: "blocked",
      blockedReason: "waits_for_task",
      group: "waiting",
      waitsFor: [
        { id: one.id, title: one.title, status: "open" },
        { id: two.id, status: "open" },
      ],
    });
    expect((await readTask(person, one.id)).neededBy).toEqual([
      { id: last.id, title: last.title, status: "blocked" },
    ]);
    const [a, b] = [new Worker(person), new Worker(person)];
    const [first, second] = [await a.take(), await b.take()];
    const early = await new Worker(person).ask();
    expect(early.code).toBe("task.none_ready");
    expect(early.message).toContain("wait for other tasks");
    await a.result(first, [ANSWER]);
    expect((await new Worker(person).ask()).code).toBe("task.none_ready");
    await b.result(second, [ANSWER]);
    // Nobody has to wait for the every-minute job.
    const given = await new Worker(person).ask();
    expect(given).toMatchObject({ code: "task.taken", task: { id: last.id } });
    expect(given.work?.results).toMatchObject([
      { task: one.title, status: "done", answers: { answer: { value: ANSWER.value } } },
      { task: two.title, status: "done" },
    ]);
    expect(await kinds(person, last.id)).toEqual(["created", "ready", "taken"]);
  });

  it("CR-185 opens at once when what it waits for was done before", async () => {
    const { person } = await team();
    const before = await addTask(person);
    await finish(person, before.id);
    expect(await waitingFor(person, [before.id])).toMatchObject({ status: "open" });
  });

  it("CR-185 when one fails it asks a person, goes on or stops, as it was told", async () => {
    const { person } = await team();
    const before = await addTask(person);
    const asks = await waitingFor(person, [before.id]);
    const goesOn = await waitingFor(person, [before.id], { ifItFails: "go_on" });
    const stops = await waitingFor(person, [before.id], { ifItFails: "cancel" });
    const after = await waitingFor(person, [stops.id], { ifItFails: "cancel" });
    await decide(person, before.id, "cancel");
    await minute();
    expect(await readTask(person, asks.id)).toMatchObject({
      status: "blocked",
      blockedReason: "awaited_failed",
      group: "needs_you",
    });
    expect(await readTask(person, goesOn.id)).toMatchObject({ status: "open" });
    expect(await readTask(person, stops.id)).toMatchObject({ status: "cancelled" });
    await minute();
    expect(await readTask(person, after.id)).toMatchObject({ status: "cancelled" });
    const given = await new Worker(person).ask();
    expect(given.task?.id).toBe(goesOn.id);
    expect(given.work?.results).toEqual([{ task: before.title, status: "cancelled", answers: {} }]);
    expect(await decide(person, asks.id, "try_again")).toMatchObject({ status: "open" });
  });

  it("CR-185 goes on without a late one after the time given, and a person can stop the wait", async () => {
    const { person } = await team();
    const slow = await addTask(person);
    const late = await waitingFor(person, [slow.id], { goOnAfterMinutes: 120 });
    const patient = await waitingFor(person, [slow.id]);
    expect(late.retryAt).toBe(clock.now() + 120 * MS_PER_MINUTE);
    expect(patient.retryAt).toBeNull();
    clock.advance(119 * MS_PER_MINUTE);
    await minute();
    expect((await readTask(person, late.id)).status).toBe("blocked");
    clock.advance(MS_PER_MINUTE);
    await minute();
    const opened = await readTask(person, late.id);
    expect(opened).toMatchObject({ status: "open" });
    expect(opened.history.at(-1)).toMatchObject({ kind: "ready", data: { without: [slow.id] } });
    expect((await readTask(person, patient.id)).status).toBe("blocked");
    expect(await decide(person, patient.id, "try_again")).toMatchObject({ status: "open" });
  });

  it("CR-185 passes its urgency and due time down the chain, but never over a person's choice", async () => {
    const { person } = await team();
    const far = await addTask(person);
    const near = await waitingFor(person, [far.id]);
    const chosen = await addTask(person, { priority: "low" });
    const dueAt = clock.now() + MS_PER_DAY;
    await addTask(person, {
      priority: "top",
      dueAt,
      waitsFor: { taskIds: [near.id, chosen.id] },
    });
    expect(await readTask(person, near.id)).toMatchObject({ priority: "urgent", dueAt });
    expect(await readTask(person, far.id)).toMatchObject({ priority: "urgent", dueAt });
    expect(await readTask(person, chosen.id)).toMatchObject({ priority: "low", dueAt });
    expect(await kinds(person, far.id)).toEqual(["created", "hurried"]);
  });

  it("CR-185 refuses a chain that is too long, an unknown task and mail of two mailboxes", async () => {
    const { workspaceId, person } = await team();
    let { id } = await addTask(person);
    for (let length = 2; length <= TASK_CHAIN_MAX; length += 1)
      ({ id } = await waitingFor(person, [id]));
    const add = (over: Record<string, unknown>) =>
      send("POST", "/v1/tasks", person, { type: "look_something_up", title: "One more", ...over });
    const refused = async (over: Record<string, unknown>) =>
      (await refusedWith(add(over), 422)).code;
    expect(await refused({ waitsFor: { taskIds: [id] } })).toBe("task.chain_too_long");
    const stranger = await addTask((await team()).person);
    expect(await refused({ waitsFor: { taskIds: [stranger.id] } })).toBe("task.subject_unknown");
    const mine = await addTask(person, {
      threadId: await privateThread(workspaceId, person.userId),
    });
    const other = await privateThread(workspaceId, person.userId);
    expect(await refused({ threadId: other, waitsFor: { taskIds: [mine.id] } })).toBe(
      "task.waits_for_other_mail",
    );
    // What waits for private mail is as private itself.
    const next = await waitingFor(person, [mine.id]);
    const colleague = { ...person, userId: "0123456789abcdef01234567" };
    const asked = send("GET", `/v1/tasks/${next.id}`, { ...colleague, deny: "ownership.manage" });
    expect((await asked).status).toBe(404);
    expect(await rowsOf(workspaceId, taskLinks)).toHaveLength(TASK_CHAIN_MAX);
  });

  it("CR-185 opens a waiting task once when all it waits for end in the same instant", async () => {
    const { person } = await team();
    const before = await Promise.all(Array.from({ length: 5 }, () => addTask(person)));
    const { id } = await waitingFor(
      person,
      before.map((task) => task.id),
    );
    const workers = before.map(() => new Worker(person));
    const taken = await Promise.all(workers.map((worker) => worker.take()));
    await Promise.all([
      ...workers.map((worker, at) => {
        const task = taken[at];
        if (task === undefined) throw new Error("no task");
        return worker.result(task, [ANSWER]);
      }),
      minute(),
      minute(),
    ]);
    await minute();
    expect(await kinds(person, id)).toEqual(["created", "ready"]);
  });
});
