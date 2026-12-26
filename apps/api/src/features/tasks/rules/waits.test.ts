// CR-185: rules that wait: for a person's yes before anything starts, for
// days in which nobody answers, and an agent that may only propose a task.
import { tasks } from "@ce/db";
import { describe, expect, it } from "vitest";
import { newId } from "@ce/core/ids";
import { MS_PER_DAY } from "@ce/core/time";
import {
  contextFor,
  addCompany,
  content,
  step,
  tasksOf,
  trigger,
  withRule,
} from "../fixtures/rules.ts";
import {
  answerOf,
  clock,
  db,
  decide,
  minute,
  readTask,
  refusedWith,
  send,
  team,
  useTasksApi,
  Worker,
} from "../fixtures/tasks-api.ts";
import { answerWaitsFor, runRules } from "./run.ts";

useTasksApi();

describe("a rule that asks first", () => {
  async function suggested() {
    const setup = await withRule({ askFirst: true });
    const { person, rule, typeId, workspaceId } = setup;
    const steps = [step(typeId), step(typeId, { title: "Then this", after: [0] })];
    await answerOf(send("PATCH", `/v1/task-rules/${rule.id}`, person, { version: 1, steps }));
    await runRules(contextFor(workspaceId), trigger());
    const [first, then] = await tasksOf(workspaceId);
    return { ...setup, first: first?.id ?? "", then: then?.id ?? "" };
  }

  it("CR-185 no agent gets its task until a person says yes", async () => {
    const { person, first } = await suggested();
    expect(await readTask(person, first)).toMatchObject({
      status: "blocked",
      blockedReason: "suggested",
      group: "needs_you",
    });
    const agent = new Worker(person);
    expect((await agent.ask()).code).not.toBe("task.taken");
    const accepted = await decide(person, first, "accept");
    expect(accepted).toMatchObject({ status: "open", blockedReason: null });
    expect((await agent.take()).id).toBe(first);
    const { version } = await readTask(person, first);
    const again = { action: "accept", version };
    const refused = send("POST", `/v1/tasks/${first}/decision`, person, again);
    expect((await refusedWith(refused, 409)).code).toBe("task.wrong_state");
  });

  it("CR-185 a no ends what waits for it too", async () => {
    const { person, first, then } = await suggested();
    await decide(person, first, "cancel");
    await minute();
    expect((await readTask(person, then)).status).toBe("cancelled");
  });

  it("CR-185 an agent may only propose a task when the user did not ask for it", async () => {
    const { person } = await team();
    const body = { type: "look_something_up", title: "Compare us with a rival", suggest: true };
    const { task } = await answerOf<{ task: { blockedReason: string } }>(
      send("POST", "/v1/tasks", person, body),
      201,
    );
    expect(task.blockedReason).toBe("suggested");
  });
});

describe("a rule for when nobody answers", () => {
  it("CR-185 its task starts after the wait, and not before", async () => {
    const { workspaceId, person } = await withRule({ start: "no_answer", waitDays: 5 });
    await runRules(contextFor(workspaceId), trigger({ start: "no_answer" }));
    const [task] = await tasksOf(workspaceId);
    const status = async () => (await readTask(person, task?.id ?? "")).status;
    expect(await readTask(person, task?.id ?? "")).toMatchObject({
      blockedReason: "not_yet",
      group: "waiting",
    });
    clock.advance(5 * MS_PER_DAY - 1);
    await minute();
    expect(await status()).toBe("blocked");
    clock.advance(1);
    await minute();
    expect(await status()).toBe("open");
  });
});

it("CR-185 an answer waits for the rules that say so, as long as the longest allows", async () => {
  const { workspaceId, typeId, person } = await withRule({
    start: "reply_labelled",
    labels: ["Interested"],
    answerWaitsHours: 4,
  });
  const other = content(typeId, { start: "reply_labelled", name: "Not waited for" });
  await answerOf(send("POST", "/v1/task-rules", person, { ...other, on: true }), 201);
  const companyId = await addCompany(workspaceId, "Northwind");
  const ran = await runRules(
    contextFor(workspaceId),
    trigger({ start: "reply_labelled", label: "Interested", companyId }),
  );
  expect(ran).toHaveLength(2);
  const mailboxId = newId("mbx");
  expect(await answerWaitsFor(contextFor(workspaceId), ran, mailboxId)).toEqual({
    taskIds: ran.find(({ rule }) => rule.content.name !== other.name)?.taskIds,
    ifItFails: "go_on",
    goOnAfterMinutes: 240,
  });
  expect(await answerWaitsFor(contextFor(workspaceId), [], mailboxId)).toBeUndefined();
  // CR-221: nor for one that uses mail of another mailbox.
  await db()
    .forWorkspace(workspaceId)
    .update(tasks, { mailboxId: newId("mbx") });
  expect(await answerWaitsFor(contextFor(workspaceId), ran, mailboxId)).toBeUndefined();
});
