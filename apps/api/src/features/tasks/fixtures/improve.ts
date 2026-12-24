/** Finished work to learn from (CR-185): tasks of one type, as many as needed, some turned down. */
import { newId, type Id } from "@ce/core/ids";
import { IMPROVE_TYPE } from "@ce/core/tasks";
import { and, eq, taskHistory, tasks } from "@ce/db";
import type { TaskRow } from "../context.ts";
import { askWhenDue } from "../improve/ask.ts";
import { contextFor } from "./rules.ts";
import {
  addTask,
  answerOf,
  clock,
  db,
  send,
  team,
  typesFor,
  Worker,
  type As,
  type TypeView,
} from "./tasks-api.ts";

export const TOO_LONG = "Two sentences are enough. This is a whole page.";

export interface Learning {
  readonly workspaceId: Id<"ws">;
  readonly person: As;
  readonly type: TypeView;
}

export const typeNow = async (person: As, key = "look_something_up"): Promise<TypeView> => {
  const found = (await typesFor(person)).find((type) => type.key === key);
  if (found === undefined) throw new Error(`no type ${key}`);
  return found;
};

/** Finished tasks of the lookup type; the first `turnedDown` were rejected for being too long. */
export async function finish(
  { workspaceId, person }: Pick<Learning, "workspaceId" | "person">,
  count: number,
  turnedDown: number,
  over: Partial<TaskRow> = {},
): Promise<TaskRow[]> {
  const { id } = await addTask(person);
  const repository = db().forWorkspace(workspaceId);
  const [model] = await repository.select(tasks, { where: eq(tasks.id, id) });
  if (model === undefined) throw new Error("no task to copy");
  await repository.delete(tasks, eq(tasks.id, id));
  const rows = Array.from({ length: count }, (_, at) => ({
    ...model,
    id: newId("tsk"),
    workKey: crypto.randomUUID(),
    status: at < turnedDown ? ("failed" as const) : ("done" as const),
    personNote: at < turnedDown ? TOO_LONG : null,
    finishedAt: clock.now(),
    ...over,
  }));
  const lines = rows.slice(0, turnedDown).map((row) => ({
    taskId: row.id,
    version: 2,
    kind: "rejected" as const,
    typeId: row.typeId,
    mailboxId: row.mailboxId,
    attempt: 1,
    agentId: null,
    userId: person.userId,
    note: TOO_LONG,
    failed: false,
    answers: null,
    data: null,
  }));
  for (const query of repository.insertMany(tasks, rows)) await query;
  for (const query of repository.insertMany(taskHistory, lines)) await query;
  const [last] = rows;
  if (last !== undefined) await due(workspaceId, last.id);
  return await repository.select(tasks, {
    where: and(eq(tasks.typeId, model.typeId), eq(tasks.finishedAt, clock.now())),
  });
}

/** What the event of a finished task does. */
export async function due(workspaceId: Id<"ws">, taskId: string): Promise<boolean> {
  const context = contextFor(workspaceId);
  const [task] = await context.repository.select(tasks, { where: eq(tasks.id, taskId) });
  if (task === undefined) throw new Error("no task");
  return await askWhenDue(context, task);
}

/** The tasks to improve a type, newest first. */
export const improving = async (workspaceId: Id<"ws">): Promise<TaskRow[]> =>
  (await db().forWorkspace(workspaceId).select(tasks))
    .filter(({ aboutTypeId }) => aboutTypeId !== null)
    .toSorted((one, other) => other.createdAt - one.createdAt);

/** A type with enough finished work to learn from, and the agent that was given the task. */
export async function toImprove() {
  const { workspaceId, person } = await team();
  const done = await finish({ workspaceId, person }, 20, 4);
  const worker = new Worker(person);
  const outcome = await worker.ask();
  if (outcome.task === undefined) throw new Error("no task to improve the type");
  const { id, attempt } = outcome.task;
  const turnedDown = done.filter(({ status }) => status === "failed").map((task) => task.id);
  const type = await typeNow(person);
  return {
    workspaceId,
    person,
    type,
    worker,
    task: { id, attempt },
    material: outcome.work?.material ?? "",
    cases: turnedDown,
  };
}

/** A suggestion that limits the answer to 40 words, as an agent sends it. */
export const suggestion = (cases: readonly string[], over: Record<string, unknown> = {}) =>
  Object.entries<unknown>({
    change: true,
    why: "4 of 20 answers were turned down for their length. A limit stops them earlier.",
    version: 1,
    cases,
    field_changes: [{ field: "answer", setting: "max_words", value: 40 }],
    ...over,
  }).flatMap(([name, value]) => (value === undefined ? [] : [{ name, value }]));

export const askNow = (person: As, typeId: string, status = 201) =>
  answerOf<{ task: { id: string; type: { id: string } }; existing: boolean }>(
    send("POST", `/v1/task-types/${typeId}/improve`, person),
    status,
  );
export { IMPROVE_TYPE };
