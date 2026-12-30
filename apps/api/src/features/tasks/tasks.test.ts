// CR-185: the list of tasks and their types. The same work is listed once, a
// type is data with versions, and work in progress keeps the version it has.
import { companies, tasks } from "@ce/db";
import { newId } from "@ce/core/ids";
import { MS_PER_DAY } from "@ce/core/time";
import { describe, expect, it } from "vitest";
import {
  addTask,
  ANSWER,
  answerOf,
  clock,
  db,
  decide,
  field,
  member,
  readTask,
  refusedWith,
  rowsOf,
  send,
  team,
  typesFor,
  useTasksApi,
  Worker,
  type TaskPageView,
  type TaskView,
  type TypeView,
} from "./fixtures/tasks-api.ts";

useTasksApi();

const listed = async (person: Parameters<typeof send>[2], query: string) =>
  await answerOf<TaskPageView>(send("GET", `/v1/tasks?${query}`, person));

describe("adding tasks", () => {
  it("CR-185 lists the same work once, also when asked twice at once", async () => {
    const { workspaceId, person } = await team();
    const body = { type: "look_something_up", title: "Team size", details: "How many?" };
    const add = (over = {}) => send("POST", "/v1/tasks", person, { ...body, ...over });
    const both = await Promise.all([add(), add({ title: " team  SIZE " })]);
    expect(both.map(({ status }) => status).sort()).toEqual([200, 201]);
    expect(await rowsOf(workspaceId, tasks)).toHaveLength(1);
    expect((await add({ details: "Since when?" })).status).toBe(201);
  });

  it("CR-185 reuses a result of the last 30 days, unless asked to do it again", async () => {
    const { person } = await team();
    const body = { type: "look_something_up", title: "Team size" };
    const add = (over = {}) => send("POST", "/v1/tasks", person, { ...body, ...over });
    await answerOf(add(), 201);
    const worker = new Worker(person);
    await worker.result(await worker.take(), [ANSWER]);
    expect(await answerOf(add())).toMatchObject({ existing: true, task: { status: "done" } });
    clock.advance(31 * MS_PER_DAY);
    await answerOf(add(), 201);
    await worker.result(await worker.take(), [ANSWER]);
    await answerOf(add({ again: true }), 201);
  });

  it("CR-185 fills in the company, and refuses one that is not there", async () => {
    const { workspaceId, person } = await team();
    const companyId = newId("co");
    await db().forWorkspace(workspaceId).insert(companies, {
      id: companyId,
      name: "Fake Bakery",
      domain: "bakery.example.com",
      status: "new",
      source: "domains",
      addedBy: person.userId,
    });
    await addTask(person, { companyId });
    expect((await new Worker(person).ask()).work?.about.company).toEqual({
      id: companyId,
      name: "Fake Bakery",
      website: "bakery.example.com",
    });
    const body = { type: "look_something_up", title: "X", companyId: newId("co") };
    expect((await refusedWith(send("POST", "/v1/tasks", person, body), 422)).details).toEqual({
      unknown: "companyId",
    });
  });

  it("CR-185 keeps workspaces apart", async () => {
    const [one, two] = [await team(), await team()];
    const task = await addTask(one.person);
    expect((await send("GET", `/v1/tasks/${task.id}`, two.person)).status).toBe(404);
    expect((await new Worker(two.person).ask()).code).toBe("task.none_ready");
  });

  it("CR-185 shows people four groups and counts them", async () => {
    const { person } = await team();
    for (let each = 0; each < 4; each += 1) await addTask(person);
    const worker = new Worker(person);
    await worker.result(await worker.take(), [ANSWER]);
    await worker.giveBack(await worker.take(), "info_missing");
    await worker.take();
    expect(await answerOf(send("GET", "/v1/tasks/summary", person))).toEqual({
      needsYou: 1,
      inProgress: 1,
      waiting: 1,
      done: 1,
    });
    for (const group of ["needs_you", "in_progress", "waiting", "done"])
      expect((await listed(person, `group=${group}`)).items.map((item) => item.group)).toEqual([
        group,
      ]);
  });

  it("CR-185 pages a long list", async () => {
    const { person } = await team();
    await Promise.all(Array.from({ length: 51 }, () => addTask(person)));
    const first = await listed(person, "group=waiting");
    const second = await listed(person, "group=waiting&page=2");
    expect([first.items.length, first.next, second.items.length, second.next]).toEqual([
      50,
      2,
      1,
      null,
    ]);
  });

  it("CR-185 lets a person put a task first and change what it says", async () => {
    const { person } = await team();
    await addTask(person, { priority: "urgent" });
    const task = await addTask(person);
    const edit = {
      version: 1,
      priority: "top",
      title: "Do this now",
      dueAt: clock.now() + MS_PER_DAY,
    };
    const edited = await answerOf<TaskView>(send("PATCH", `/v1/tasks/${task.id}`, person, edit));
    expect(edited).toMatchObject({ priority: "top", title: "Do this now", version: 2 });
    expect((await new Worker(person).take()).id).toBe(task.id);
    expect((await refusedWith(send("PATCH", `/v1/tasks/${task.id}`, person, edit), 409)).code).toBe(
      "task.changed",
    );
  });

  it("CR-185 refuses to reopen a task whose work is open again elsewhere", async () => {
    const { person } = await team();
    const task = await addTask(person, { title: "Once" });
    await decide(person, task.id, "cancel");
    await addTask(person, { title: "Once" });
    const body = { action: "reopen", version: 2 };
    expect(
      (await refusedWith(send("POST", `/v1/tasks/${task.id}/decision`, person, body), 409)).code,
    ).toBe("task.same_work");
  });
});

describe("task types", () => {
  const content = (name: string) => ({
    name,
    description: "Prices of the plans.",
    guide: "Open the pricing page and copy the plans.",
    fields: [field("plans", { kind: "table", options: ["plan", "price"] })],
    tools: [],
    approval: "never",
    priority: "high",
    holdMinutes: 45,
    paid: false,
    small: false,
  });
  const create = (person: Parameters<typeof send>[2], name: string) =>
    send("POST", "/v1/task-types", person, content(name));

  it("CR-185 starts every workspace with the starter types, once", async () => {
    const { workspaceId, person } = await team();
    const reads = await Promise.all([
      typesFor(person),
      typesFor(member(workspaceId)),
      typesFor(person),
    ]);
    for (const types of reads)
      expect(types.map(({ key }) => key).sort()).toEqual([
        "answer_reply",
        "check_win",
        "improve_type",
        "look_something_up",
        "make_something",
        "nudge_quiet",
        "read_reply",
        "research_company",
        "write_first_email",
      ]);
  });

  it("CR-185 runs a type a workspace made for itself, with no change to the code", async () => {
    const { person } = await team();
    const type = await answerOf<TypeView>(create(person, "Compare prices"), 201);
    expect((await refusedWith(create(person, "compare PRICES"), 409)).code).toBe(
      "task_type.name_taken",
    );
    const task = await addTask(person, { type: type.id });
    expect(task).toMatchObject({ priority: "high", needsApproval: false });
    const worker = new Worker(person);
    const rows = [{ plan: "Basic", price: 9 }];
    const outcome = await worker.result(await worker.take(), [{ name: "plans", value: rows }]);
    expect(outcome.code).toBe("task.accepted");
  });

  it("CR-185 finishes a task by the version it was taken with, and moves untouched ones on", async () => {
    const { person } = await team();
    const type = await answerOf<TypeView>(create(person, "Compare prices"), 201);
    const taken = await addTask(person, { type: type.id });
    const worker = new Worker(person);
    const held = await worker.take();
    const open = await addTask(person, { type: type.id });
    const path = `/v1/task-types/${type.id}`;
    const change = {
      version: 1,
      fields: [field("cheapest", { kind: "number" })],
      approval: "always",
    };
    const next = await answerOf<TypeView>(send("PATCH", path, person, change));
    expect(next.version).toBe(2);
    expect((await refusedWith(send("PATCH", path, person, change), 409)).code).toBe(
      "task_type.changed",
    );
    const old = await worker.result(held, [{ name: "plans", value: [{ plan: "A", price: 1 }] }]);
    expect(old.code).toBe("task.accepted");
    expect((await readTask(person, taken.id)).type.version).toBe(1);
    expect(await readTask(person, open.id)).toMatchObject({
      type: { version: 2 },
      needsApproval: true,
      fields: [{ name: "cheapest" }],
    });
  });

  it("CR-185 switches a type off for new tasks", async () => {
    const { person } = await team();
    const [type] = await typesFor(person);
    const path = `/v1/task-types/${type?.id ?? ""}`;
    expect(await answerOf(send("PATCH", path, person, { version: 1, on: false }))).toMatchObject({
      on: false,
      version: 1,
    });
    const body = { type: type?.id, title: "X" };
    expect((await refusedWith(send("POST", "/v1/tasks", person, body), 409)).code).toBe(
      "task_type.switched_off",
    );
  });
});
