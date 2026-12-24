// CR-185 on local D1: a history line is written only for a task the same batch
// took, in its own workspace; the job's read uses its index; and of two
// unfinished tasks for the same work the database keeps one.
import { newId } from "@ce/core/ids";
import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { createDatabase, createTaskReader, eq, taskHistory, tasks } from "../../src/index.ts";

const NOW = 1_800_000_000_000;
const data = createDatabase(env.DB, { now: () => NOW });

function row(over: Partial<typeof tasks.$inferInsert> = {}) {
  const id = newId("tsk");
  return {
    id,
    typeId: "tty_1",
    typeVersion: 1,
    title: "Look it up",
    details: "",
    tools: [],
    workKey: id,
    forProspect: false,
    needsApproval: false,
    holdMs: 1,
    small: false,
    paid: false,
    status: "open" as const,
    needsPerson: false,
    priority: 0,
    priorityChosen: false,
    dueOrder: 0,
    attempt: 0,
    version: 1,
    changeId: newId("cor"),
    failures: 0,
    tries: 0,
    waits: 0,
    answers: {},
    createdBy: "test",
    createdByAgent: false,
    ...over,
  };
}

const line = {
  taskId: tasks.id,
  version: tasks.version,
  kind: "taken" as const,
  typeId: tasks.typeId,
  attempt: tasks.attempt,
  failed: false,
};

beforeAll(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
});

describe("tasks on local D1", () => {
  it("CR-185 insertFrom writes one line for a row of its own workspace and none for another's", async () => {
    const [mine, theirs] = [data.forWorkspace(newId("ws")), data.forWorkspace(newId("ws"))];
    const [task, other] = [row(), row()];
    await data.batch([mine.insert(tasks, task), theirs.insert(tasks, other)]);
    await data.batch([
      mine.insertFrom(taskHistory, tasks, line, eq(tasks.id, task.id)),
      mine.insertFrom(taskHistory, tasks, line, eq(tasks.id, other.id)),
    ]);
    expect(await mine.select(taskHistory)).toMatchObject([
      { taskId: task.id, kind: "taken", failed: false, note: null, createdAt: NOW },
    ]);
    expect(await theirs.select(taskHistory)).toEqual([]);
  });

  it("CR-185 the job reads what is due in every workspace, longest due first, by its own index", async () => {
    const [a, b] = [data.forWorkspace(newId("ws")), data.forWorkspace(newId("ws"))];
    const [late, later, future] = [row({ wakeAt: 5 }), row({ wakeAt: 9 }), row({ wakeAt: 99 })];
    await data.batch([
      a.insert(tasks, later),
      b.insert(tasks, late),
      a.insert(tasks, future),
      a.insert(tasks, row()),
    ]);
    const due = await createTaskReader(env.DB).due(10, 5);
    expect(due.map(({ id }) => id)).toEqual([late.id, later.id]);
    expect(await createTaskReader(env.DB).due(10, 1)).toHaveLength(1);
    const plan = await env.DB.prepare(
      "explain query plan select id from tasks where wake_at <= ? order by wake_at limit 5",
    )
      .bind(10)
      .all<{ detail: string }>();
    expect(plan.results.map(({ detail }) => detail).join()).toContain("tasks_wake");
  });

  it("CR-185 the same work is unfinished once in a workspace", async () => {
    const mine = data.forWorkspace(newId("ws"));
    await data.batch([mine.insert(tasks, row({ workKey: "same" }))]);
    await expect(data.batch([mine.insert(tasks, row({ workKey: "same" }))])).rejects.toThrow();
    await data.batch([
      mine.insert(tasks, row({ workKey: "same", status: "done" })),
      data.forWorkspace(newId("ws")).insert(tasks, row({ workKey: "same" })),
    ]);
    expect(await mine.select(tasks, { where: eq(tasks.workKey, "same") })).toHaveLength(2);
  });
});
