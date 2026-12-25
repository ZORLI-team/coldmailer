// CR-185: giving out tasks. Each goes to one agent, in the stored order, to an
// agent that can do it and may see it; asking twice gives the same one.
import { TASK_NEXT_WAIT_SECONDS } from "@ce/core/constants";
import { MS_PER_DAY, MS_PER_MINUTE } from "@ce/core/time";
import { describe, expect, it } from "vitest";
import {
  addTask,
  answerOf,
  clock,
  decide,
  field,
  member,
  minute,
  privateThread,
  readTask,
  requestId,
  send,
  team,
  typesFor,
  useTasksApi,
  Worker,
} from "./fixtures/tasks-api.ts";

useTasksApi();

describe("taking the next task", () => {
  it("CR-185 gives an agent a number, the task and everything it needs", async () => {
    const { person } = await team();
    const added = await addTask(person, { details: "How many people work there?" });
    const outcome = await new Worker(person).ask({ name: "Research" });
    expect(outcome).toMatchObject({
      ok: true,
      code: "task.taken",
      next_step: "continue",
      agent: { name: "Research 1" },
      task: { id: added.id, status: "taken", attempt: 1, tries_left: 3 },
      work: {
        type: "Look something up",
        details: "How many people work there?",
        accepted: {},
        earlier_note: null,
        person_asks: null,
      },
    });
    expect(outcome.work?.fields.map(({ name }) => name)).toEqual(["answer"]);
    expect(outcome.task?.held_until).toBe(new Date(clock.now() + 30 * MS_PER_MINUTE).toISOString());
    expect(outcome.reference).toMatch(/^cor_/);
  });

  it("CR-185 gives each of many agents asking at once a different task", async () => {
    const { person } = await team();
    await Promise.all(Array.from({ length: 12 }, () => addTask(person)));
    const outcomes = await Promise.all(Array.from({ length: 15 }, () => new Worker(person).ask()));
    const given = outcomes.flatMap(({ task }) => (task === undefined ? [] : [task.id]));
    expect(given).toHaveLength(12);
    expect(new Set(given).size).toBe(12);
    expect(new Set(outcomes.map(({ agent }) => agent?.id)).size).toBe(15);
    expect(outcomes.filter(({ code }) => code === "task.none_ready")).toHaveLength(3);
  });

  it("CR-185 gives the same task again for the same request, even when both arrive at once", async () => {
    const { person } = await team();
    await Promise.all([addTask(person), addTask(person), addTask(person)]);
    const worker = new Worker(person);
    await worker.ask();
    const request_id = requestId();
    const twins = await Promise.all([worker.ask({ request_id }), worker.ask({ request_id })]);
    const again = await worker.ask({ request_id });
    expect(new Set([...twins, again].map(({ task }) => task?.id)).size).toBe(1);
    expect(again).toMatchObject({ code: "task.taken", task: { attempt: 1 } });
  });

  it("CR-185 gives an agent whose first answer was lost the same number and task", async () => {
    const { person } = await team();
    await Promise.all([addTask(person), addTask(person)]);
    const request_id = requestId();
    const first = await new Worker(person).ask({ request_id });
    const again = await new Worker(person).ask({ request_id });
    expect(again.agent).toEqual(first.agent);
    expect(again.task?.id).toBe(first.task?.id);
  });

  it("CR-185 gives the most urgent first, then the earliest due, then the oldest", async () => {
    const { person } = await team();
    const expected: string[] = [];
    const plain = await addTask(person);
    clock.advance(MS_PER_MINUTE);
    const later = await addTask(person, { dueAt: clock.now() + MS_PER_DAY });
    const sooner = await addTask(person, { dueAt: clock.now() + MS_PER_MINUTE });
    const urgent = await addTask(person, { priority: "urgent" });
    const top = await addTask(person, { priority: "top" });
    clock.advance(MS_PER_MINUTE);
    const youngest = await addTask(person);
    for (let round = 0; round < 6; round += 1) expected.push((await new Worker(person).take()).id);
    expect(expected).toEqual([top, urgent, sooner, later, plain, youngest].map(({ id }) => id));
  });

  it("CR-185 moves a Low task up once after two days, unless a person chose Low", async () => {
    const { person } = await team();
    const lookup = (await typesFor(person)).find(({ key }) => key === "look_something_up");
    const change = { version: 1, priority: "low" };
    await answerOf(send("PATCH", `/v1/task-types/${lookup?.id ?? ""}`, person, change));
    const low = await addTask(person);
    const chosen = await addTask(person, { priority: "low" });
    clock.advance(2 * MS_PER_DAY);
    await minute();
    expect((await readTask(person, low.id)).priority).toBe("normal");
    expect((await readTask(person, chosen.id)).priority).toBe("low");
    expect((await readTask(person, low.id)).history.map(({ kind }) => kind)).toEqual([
      "created",
      "raised",
    ]);
  });

  it("CR-185 gives a task that needs a tool only to an agent that has it", async () => {
    const { person } = await team();
    const task = await addTask(person, { tools: ["Figma"] });
    const without = await new Worker(person, ["canva"]).ask();
    expect(without).toMatchObject({ code: "task.none_ready", next_step: "stop" });
    expect(without.message).toContain("figma");
    expect((await new Worker(person, ["Figma"]).take()).id).toBe(task.id);
  });

  it("CR-185 never gives or shows a task that uses mail the person may not read", async () => {
    const { workspaceId, person } = await team();
    const other = { ...member(workspaceId), deny: "ownership.manage" as const };
    const threadId = await privateThread(workspaceId, person.userId);
    const task = await addTask(person, { threadId });
    expect((await new Worker(other).ask()).code).toBe("task.none_ready");
    expect((await send("GET", `/v1/tasks/${task.id}`, other)).status).toBe(404);
    expect(
      (
        await send("POST", "/v1/tasks", other, {
          type: "look_something_up",
          title: "Peek",
          threadId,
        })
      ).status,
    ).toBe(422);
    expect((await new Worker(person).take()).id).toBe(task.id);
  });

  it("CR-185 lets an agent hold one task, or five small ones", async () => {
    const { person } = await team();
    for (let each = 0; each < 6; each += 1) await addTask(person);
    const worker = new Worker(person);
    for (let each = 0; each < 5; each += 1) await worker.take();
    const full = await worker.ask();
    expect(full).toMatchObject({ ok: false, code: "task.too_many_held", next_step: "continue" });
    expect(full.held).toHaveLength(5);

    await addTask(person, { type: "make_something", priority: "urgent" });
    const maker = new Worker(person);
    await maker.take();
    expect((await maker.ask()).held).toHaveLength(1);
  });

  it("CR-185 gives nothing while the person, the workspace, the type or the agent is paused", async () => {
    const { workspaceId, person } = await team();
    const task = await addTask(person);
    const worker = new Worker(person);
    const pause = (scope: string, paused: boolean, id?: string) =>
      answerOf(send("POST", "/v1/task-agents/pause", person, { scope, paused, id }));
    await pause("workspace", true);
    expect(await worker.ask()).toMatchObject({ code: "assistant.paused", next_step: "stop" });
    await pause("workspace", false);
    await pause("person", true);
    // A new number does not get round it, and another person's agents go on.
    expect((await new Worker(person).ask()).code).toBe("assistant.paused");
    const colleague = new Worker(member(workspaceId));
    await colleague.giveBack(await colleague.take(), "cannot_do");
    await pause("person", false);
    await pause("type", true, task.type.id);
    expect((await worker.ask()).message).toContain("paused");
    await pause("type", false, task.type.id);
    await pause("agent", true, worker.id);
    expect((await worker.ask()).code).toBe("assistant.paused");
    await pause("agent", false, worker.id);
    expect((await worker.take()).id).toBe(task.id);
  });

  it("CR-185 says why nothing is ready, and tells agents that can wait different times", async () => {
    const { person } = await team();
    const [one, two] = [new Worker(person), new Worker(person)];
    const first = await one.ask({ can_wait: true });
    const second = await two.ask({ can_wait: true });
    expect(first).toMatchObject({ ok: true, code: "task.none_ready", next_step: "wait_and_retry" });
    expect(first.retry_after_seconds).not.toBe(second.retry_after_seconds);
    expect(await one.ask()).toMatchObject({
      next_step: "stop",
      message: expect.stringContaining("empty") as string,
    });
    const task = await addTask(person);
    await one.take();
    expect((await two.ask()).message).toContain("Other agents");
    await decide(person, task.id, "do_it_myself");
    expect((await two.ask()).message).toContain("wait for a person");
  });

  it("CR-186 a finished task may lead to the next one, so the agent asks again for a minute before it stops", async () => {
    const { person } = await team();
    await addTask(person, { fields: [field("city")] });
    const worker = new Worker(person);
    const done = await worker.result(await worker.take(), [{ name: "city", value: "Lyon" }]);
    expect(done.code, done.message).toBe("task.accepted");
    expect(await worker.ask()).toMatchObject({
      code: "task.none_ready",
      next_step: "wait_and_retry",
      retry_after_seconds: TASK_NEXT_WAIT_SECONDS,
      message: "The next tasks are being prepared. Ask again in a moment.",
    });
    clock.advance(2 * MS_PER_MINUTE);
    expect(await worker.ask()).toMatchObject({ code: "task.none_ready", next_step: "stop" });
  });

  it("CR-185 tells an agent with a number Zorli does not know to ask for a new one", async () => {
    const { workspaceId, person } = await team();
    await addTask(person);
    const worker = new Worker(person);
    await worker.take();
    const thief = new Worker(member(workspaceId));
    thief.id = worker.id;
    expect(await thief.ask()).toMatchObject({ code: "assistant.unknown", next_step: "take_next" });
  });

  it("CR-185 limits an agent to the types a person chose", async () => {
    const { person } = await team();
    const make = (await typesFor(person)).find(({ key }) => key === "make_something");
    await addTask(person);
    const worker = new Worker(person);
    await worker.giveBack(await worker.take(), "info_missing");
    await addTask(person);
    const path = `/v1/task-agents/${worker.id ?? ""}/types`;
    await answerOf(send("PUT", path, person, { typeIds: [make?.id] }));
    expect((await worker.ask()).code).toBe("task.none_ready");
    const made = await addTask(person, { type: "make_something" });
    expect((await worker.take()).id).toBe(made.id);
  });
});
