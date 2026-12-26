// CR-185: task types improve from how their tasks turn out: after enough
// finished tasks an agent looks at what people changed or turned down and
// suggests one change, and only a person makes it.
import { TASK_IMPROVE_AFTER } from "@ce/core/constants";
import { MS_PER_MINUTE } from "@ce/core/time";
import { describe, expect, it } from "vitest";
import {
  addTask,
  answerOf,
  clock,
  decide,
  readTask,
  refusedWith,
  send,
  team,
  useTasksApi,
} from "../fixtures/tasks-api.ts";
import {
  finish,
  improving,
  suggestion,
  TOO_LONG,
  toImprove,
  typeNow,
} from "../fixtures/improve.ts";

useTasksApi();

describe("asking an agent to improve a type", () => {
  it("CR-185 comes after enough finished tasks, once, and only when they teach something", async () => {
    const { workspaceId, person } = await team();
    await finish({ workspaceId, person }, TASK_IMPROVE_AFTER - 1, 2);
    expect(await improving(workspaceId)).toEqual([]);
    // Twenty now, but two that went wrong show no pattern.
    await finish({ workspaceId, person }, 1, 0);
    expect(await improving(workspaceId)).toEqual([]);
    await finish({ workspaceId, person }, 1, 1);
    const [task, ...others] = await improving(workspaceId);
    expect(others).toEqual([]);
    expect(task).toMatchObject({ status: "open", title: 'Improve "Look something up"' });
    await finish({ workspaceId, person }, TASK_IMPROVE_AFTER, 5);
    expect(await improving(workspaceId)).toHaveLength(1);
  });

  it("CR-185 gives the agent the type, what people said and which tasks show it", async () => {
    const { material, cases, type } = await toImprove();
    expect(material).toContain(`The type now: ${type.name}, version 1`);
    expect(material).toContain(type.guide);
    expect(material).toContain("Of the last 20 finished tasks, 4 were changed");
    expect(material).toContain(`A person said (rejected): ${TOO_LONG}`);
    for (const id of cases) expect(material).toContain(id);
  });
});

describe("a suggested change", () => {
  it("CR-185 waits for a person, who sees before and after, and then is the type's next version", async () => {
    const { person, worker, task, cases, type } = await toImprove();
    const waiting = await addTask(person);
    const outcome = await worker.result(task, suggestion(cases));
    expect(outcome.code).toBe("task.waiting_for_approval");
    expect((await typeNow(person)).version).toBe(1);
    const { suggestion: shown } = await readTask(person, task.id);
    expect(shown).toMatchObject({ typeId: type.id, version: 1, versionNow: 1, guide: null });
    expect(shown?.fields).toMatchObject([{ before: { name: "answer" }, after: { maxWords: 40 } }]);
    expect(shown?.cases.map(({ id }) => id).toSorted()).toEqual(cases.toSorted());
    await decide(person, task.id, "approve");
    const after = await typeNow(person);
    expect(after).toMatchObject({ version: 2, changedBy: person.userId, guide: type.guide });
    expect(after.fields[0]).toMatchObject({ name: "answer", maxWords: 40 });
    // Work nobody started follows the new version.
    expect((await readTask(person, waiting.id)).type.version).toBe(2);
  });

  it.each([
    ["no tasks that show it", { cases: undefined }, "cases"],
    ["tasks that do not exist", { cases: ["tsk_1", "tsk_2"] }, "cases"],
    ["an older version", { version: 7 }, "version"],
    ["nothing that differs", { field_changes: undefined }, "field_changes"],
    [
      "someone's address",
      { field_changes: undefined, guide: "1. Ask rhea@example.com first." },
      "guide",
    ],
    [
      "a rule about approval",
      { field_changes: [{ field: "answer", setting: "approval", value: "never" }] },
      "field_changes",
    ],
  ])("CR-185 is refused with %s", async (_what, over, name) => {
    const { worker, task, cases } = await toImprove();
    const outcome = await worker.result(task, suggestion(cases, over));
    expect(outcome.code).toBe("task.result_needs_fixing");
    expect(outcome.fields?.map((problem) => problem.name)).toEqual([name]);
  });

  it("CR-185 that says nothing needs to change ends the task, and nobody has to look", async () => {
    const { person, worker, task } = await toImprove();
    const why = "The four were turned down for different reasons.";
    const fields = suggestion([], {
      change: false,
      why,
      cases: undefined,
      field_changes: undefined,
    });
    expect((await worker.result(task, fields)).code).toBe("task.accepted");
    expect((await typeNow(person)).version).toBe(1);
  });

  it("CR-185 turned down is not made again, and the next one needs new tasks", async () => {
    const { workspaceId, person, worker, task, cases } = await toImprove();
    await worker.result(task, suggestion(cases));
    await decide(person, task.id, "reject", "Some answers need more words.");
    clock.advance(MS_PER_MINUTE);
    await finish({ workspaceId, person }, TASK_IMPROVE_AFTER - 1, 6);
    expect(await improving(workspaceId)).toHaveLength(1);
    clock.advance(MS_PER_MINUTE);
    await finish({ workspaceId, person }, 1, 0);
    const again = await worker.ask();
    if (again.task === undefined) throw new Error("no second suggestion was asked for");
    expect(again.work?.material).toContain("Turned down (Some answers need more words.)");
    const outcome = await worker.result(again.task, suggestion(cases));
    expect(outcome.fields).toMatchObject([
      { name: "field_changes", expected: expect.stringContaining("turned down before") as string },
    ]);
  });

  it("CR-185 for a type that changed meanwhile cannot be accepted, and can be asked for anew", async () => {
    const { person, worker, task, cases, type } = await toImprove();
    await worker.result(task, suggestion(cases));
    await answerOf(
      send("PATCH", `/v1/task-types/${type.id}`, person, { version: 1, description: "Facts." }),
    );
    const { version, suggestion: shown } = await readTask(person, task.id);
    expect(shown).toMatchObject({ version: 1, versionNow: 2 });
    const approving = send("POST", `/v1/tasks/${task.id}/decision`, person, {
      action: "approve",
      version,
    });
    expect((await refusedWith(approving, 409)).code).toBe("task_type.changed");
    await decide(person, task.id, "ask_changes", "The type changed. Look again.");
    const next = await worker.take();
    expect(next.id).toBe(task.id);
    const outcome = await worker.result(next, suggestion(cases, { version: 2 }));
    expect(outcome.code).toBe("task.waiting_for_approval");
    await decide(person, task.id, "approve");
    expect(await typeNow(person)).toMatchObject({ version: 3, description: "Facts." });
  });
});
