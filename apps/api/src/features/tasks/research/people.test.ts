// CR-221: the people a research result names: everyone who is wrong is named
// at once, and one wrong person does not cost the task the others.
import { contacts } from "@ce/db";
import { expect, it } from "vitest";
import { takeWork } from "../fixtures/replies.ts";
import { answers, research, settle, study, useResearchTasks } from "../fixtures/research.ts";
import { db, publish } from "../fixtures/tasks-api.ts";

useResearchTasks();

const named = (page: string, ...names: string[]) => ({
  name: "people",
  value: names.map((name) => ({ name, title: "Head of Finance", page, address: "" })),
});

async function asked() {
  const each = await study();
  await research(each);
  const page = `https://${each.domain}/team`;
  publish(page, "<p>Dana Whitfield, Head of Finance</p>");
  return { each, page, ...(await takeWork(each.person)) };
}

it("CR-221 names every wrong person at once, and keeps the right ones on the last try", async () => {
  const { each, page, worker, task } = await asked();
  const people = named(page, "Robin Fable", "Dana Whitfield", "Ada Fable");
  const first = await worker.result(task, [...answers(each), people]);
  expect(first.fields).toHaveLength(1);
  expect(first.fields?.[0]?.expected).toMatch(/Robin Fable.*Ada Fable/);
  expect(first.fields?.[0]?.expected).not.toContain("Dana");
  await worker.result(task, [people]);
  const last = await worker.result(task, [people]);
  expect(last.code, last.message).toBe("task.accepted");
  await settle(each);
  const rows = await db().forWorkspace(each.workspaceId).select(contacts);
  expect(rows.map(({ name }) => name)).toEqual(["Dana Whitfield"]);
});

it("CR-221 finishes without people when none of them is right", async () => {
  const { each, page, worker, task } = await asked();
  const people = named(page, "Robin Fable");
  await worker.result(task, [...answers(each), people]);
  await worker.result(task, [people]);
  expect((await worker.result(task, [people])).code).toBe("task.accepted");
});
