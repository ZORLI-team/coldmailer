// CR-185: a person teaches a type at once with a note that always holds, asks
// for a suggestion when they like, and sees how each version does.
import { TASK_DETAILS_MAX_CHARACTERS } from "@ce/core/constants";
import { threads } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  addTask,
  ANSWER,
  answerOf,
  db,
  decide,
  privateThread,
  readTask,
  refusedWith,
  send,
  team,
  useTasksApi,
  Worker,
  type As,
} from "../fixtures/tasks-api.ts";
import { askNow, finish, improving, typeNow } from "../fixtures/improve.ts";

useTasksApi();

const NOTE = "Name the year of every figure.";

/** A result that waits for the person. */
async function handedIn(person: As) {
  const { id } = await addTask(person, { forProspect: true });
  const worker = new Worker(person);
  expect((await worker.result(await worker.take(), [ANSWER])).code).toBe(
    "task.waiting_for_approval",
  );
  const { version } = await readTask(person, id);
  return { id, worker, path: `/v1/tasks/${id}/decision`, version };
}

describe("a note that always holds", () => {
  it("CR-185 joins the type's guide with the decision, and later tasks have it", async () => {
    const { person } = await team();
    const { path, version, worker } = await handedIn(person);
    await answerOf(
      send("POST", path, person, { action: "ask_changes", version, note: NOTE, always: true }),
    );
    const type = await typeNow(person);
    expect(type.version).toBe(2);
    expect(type.guide.endsWith(`\nAlways: ${NOTE}`)).toBe(true);
    await worker.result(await worker.take(), [ANSWER]);
    await addTask(person);
    expect((await worker.ask()).work?.guide).toContain(NOTE);
  });

  it("CR-185 needs the right to change types and room in the guide, and then nothing is decided", async () => {
    const { person } = await team();
    const { id, path, version } = await handedIn(person);
    const body = { action: "reject", version, note: NOTE, always: true };
    const reviewer = { ...person, deny: "offers.update" as const };
    expect((await refusedWith(send("POST", path, reviewer, body), 403)).code).toBe(
      "auth.forbidden",
    );
    const type = await typeNow(person);
    const guide = "x".repeat(TASK_DETAILS_MAX_CHARACTERS);
    await answerOf(send("PATCH", `/v1/task-types/${type.id}`, person, { version: 1, guide }));
    expect((await refusedWith(send("POST", path, person, body), 422)).code).toBe(
      "task_type.guide_full",
    );
    expect((await readTask(person, id)).status).toBe("review");
    await answerOf(send("POST", path, reviewer, { ...body, always: false }));
    expect((await typeNow(person)).version).toBe(2);
  });
});

describe("asking for a suggestion", () => {
  it("CR-185 works at any time once a task taught something, and answers the one there is", async () => {
    const { workspaceId, person } = await team();
    const type = await typeNow(person);
    const path = `/v1/task-types/${type.id}/improve`;
    await finish({ workspaceId, person }, 3, 0);
    expect((await refusedWith(send("POST", path, person), 422)).code).toBe(
      "task_type.nothing_to_learn",
    );
    await finish({ workspaceId, person }, 1, 1);
    const { task } = await askNow(person, type.id);
    const again = await askNow(person, type.id, 200);
    expect(again).toMatchObject({ existing: true, task: { id: task.id } });
  });

  it("CR-185 keeps private mail to the people who may read it", async () => {
    const { workspaceId, person } = await team();
    const type = await typeNow(person);
    await privateThread(workspaceId, "usr_other");
    const [thread] = await db().forWorkspace(workspaceId).select(threads);
    const mailboxId = thread?.mailboxId ?? "";
    await finish({ workspaceId, person }, 20, 4, { mailboxId });
    const [task] = await improving(workspaceId);
    expect(task?.mailboxId).toBe(mailboxId);
    await refusedWith(send("GET", `/v1/tasks/${task?.id ?? ""}`, person), 404);
    expect((await new Worker(person).ask()).task).toBeUndefined();
    expect(
      (await refusedWith(send("POST", `/v1/task-types/${type.id}/improve`, person), 422)).code,
    ).toBe("task_type.nothing_to_learn");
  });
});

describe("the versions of a type", () => {
  it("CR-185 show how the tasks of each turned out, and an earlier one can be used again", async () => {
    const { workspaceId, person } = await team();
    const first = await typeNow(person);
    await finish({ workspaceId, person }, 5, 2);
    const change = (version: number, guide: string) =>
      answerOf(send("PATCH", `/v1/task-types/${first.id}`, person, { version, guide }));
    await change(1, "Keep it short.");
    const { id, path, version, worker } = await handedIn(person);
    await answerOf(send("POST", path, person, { action: "ask_changes", version, note: NOTE }));
    await worker.result(await worker.take(), [ANSWER]);
    await decide(person, id, "approve");
    const { items } = await answerOf<{
      items: { version: number; content: { guide: string } }[];
    }>(send("GET", `/v1/task-types/${first.id}/versions`, person));
    expect(items).toMatchObject([
      { version: 2, finished: 1, changed: 1, turnedDown: 0, wentWrong: 0 },
      { version: 1, finished: 5, changed: 0, turnedDown: 2, wentWrong: 0 },
    ]);
    await change(2, items[1]?.content.guide ?? "");
    expect(await typeNow(person)).toMatchObject({ version: 3, guide: first.guide });
  });
});
