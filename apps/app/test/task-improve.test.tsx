// CR-185: task types that get better: reading a suggested change, a note that
// joins the guide, and a type's versions, from a scripted network.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import type { Schemas } from "@ce/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ACCESS } from "./fixtures/attributes.ts";
import { API, apiError, installNetwork, json, type Routes } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import {
  access,
  ASKING,
  DECIDE,
  detail,
  LOOK_UP,
  REVIEW,
  task,
  TASK,
  taskRoutes,
  taskType,
  TYPES,
  versionsOf,
} from "./fixtures/tasks.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

async function violations(): Promise<string[]> {
  const result = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

const openTask = async () =>
  within(await screen.findByRole("dialog", { name: "Find the team size of Copperleaf" }));

describe("a suggested change", () => {
  const answer = taskType().fields[0];
  if (answer === undefined) throw new Error("the type has a field");
  const suggestion: NonNullable<Schemas.TaskDetail["suggestion"]> = {
    ...{ typeId: LOOK_UP, typeName: "Look something up", version: 2, versionNow: 2 },
    guide: { before: "1. Search.\n2. Quote.", after: "1. Search.\n2. Quote.\n3. Give the year." },
    fields: [
      { before: answer, after: { ...answer, maxWords: 60, mustInclude: ["as of"] } },
      {
        before: null,
        after: { ...answer, name: "year", label: "Year", help: "The year it was true" },
      },
    ],
    cases: [{ id: ASKING, title: "Headcount of Northwind", status: "done" }],
  };
  const suggested = (change: Partial<typeof suggestion> = {}) =>
    detail({
      suggestion: { ...suggestion, ...change },
      answers: {
        why: { value: "Three people added the year.", sourceUrl: null, quote: null, checked: null },
      },
    });

  it("CR-185 shows why, only what changes beside what it was, and the tasks behind it", async () => {
    installNetwork(taskRoutes({ [TASK]: () => json(200, suggested()) }));
    renderAppAt(`/tasks?task=${REVIEW}`);
    const sheet = await openTask();
    expect(sheet.getByText("Three people added the year.")).toBeTruthy();
    const guide = within(sheet.getByRole("region", { name: "Steps" }));
    expect(guide.getByText("3. Give the year.")).toBeTruthy();
    expect(guide.queryByText("1. Search.")).toBeNull();
    const field = within(sheet.getByRole("region", { name: "Field: Answer" }));
    expect(field.getByText("At most 100 words")).toBeTruthy();
    expect(field.getByText("At most 60 words")).toBeTruthy();
    expect(field.getByText("Must mention: as of")).toBeTruthy();
    const added = within(sheet.getByRole("region", { name: "New field: Year" }));
    expect(added.getByText("The year it was true")).toBeTruthy();
    expect(
      sheet.getByRole("link", { name: "Headcount of Northwind" }).getAttribute("href"),
    ).toContain(ASKING);
    expect(
      sheet.getByRole("link", { name: "Look something up, version 2" }).getAttribute("href"),
    ).toBe(`/settings/task-types/${LOOK_UP}`);
    expect(sheet.queryByText("The type changed since")).toBeNull();
    expect(await violations()).toEqual([]);
  });

  it("CR-185 says when the type changed since, and what the refusal means", async () => {
    installNetwork(
      taskRoutes({
        [TASK]: () => json(200, suggested({ versionNow: 3 })),
        [DECIDE]: () => apiError(409, "task_type.changed"),
      }),
    );
    renderAppAt(`/tasks?task=${REVIEW}`);
    const sheet = await openTask();
    expect(sheet.getByText("The type changed since")).toBeTruthy();
    await userEvent.click(sheet.getByRole("button", { name: "Approve and open next" }));
    expect(await sheet.findByText(/Someone changed this task type/)).toBeTruthy();
  });
});

describe("a note for every task of the type", () => {
  const EVERY = "Do this in every task of this type";

  it("CR-185 joins the guide only when that is ticked, and the types are read again", async () => {
    const network = installNetwork(taskRoutes({ [DECIDE]: () => json(200, task()) }));
    renderAppAt(`/tasks?task=${REVIEW}`);
    const sheet = await openTask();
    await userEvent.click(sheet.getByRole("button", { name: "Ask for changes" }));
    await userEvent.type(sheet.getByLabelText("What should change?"), "Give the year");
    await userEvent.click(sheet.getByRole("checkbox", { name: EVERY }));
    expect(await violations()).toEqual([]);
    const read = network.sent(TYPES).length;
    await userEvent.click(sheet.getByRole("button", { name: "Ask for changes" }));
    await screen.findByText(/Sent back with your note/);
    expect(network.sent(DECIDE)[0]?.body).toEqual({
      action: "ask_changes",
      version: 4,
      note: "Give the year",
      always: true,
    });
    await waitFor(() => {
      expect(network.sent(TYPES).length).toBeGreaterThan(read);
    });
  });

  it("CR-185 is not offered to someone who may not change types", async () => {
    installNetwork(
      taskRoutes({ [ACCESS]: () => access("drafts.read", "drafts.approve", "drafts.update") }),
    );
    renderAppAt(`/tasks?task=${REVIEW}`);
    const sheet = await openTask();
    await userEvent.click(sheet.getByRole("button", { name: "Ask for changes" }));
    expect(sheet.getByLabelText("What should change?")).toBeTruthy();
    expect(sheet.queryByRole("checkbox", { name: EVERY })).toBeNull();
  });
});

describe("the versions of a type", () => {
  const IMPROVE = `POST ${API}/v1/task-types/${LOOK_UP}/improve`;
  const CHANGE = `PATCH ${API}/v1/task-types/${LOOK_UP}`;
  const { name, description, fields, tools, approval, priority, holdMinutes, paid, small, on } =
    taskType();
  const content = (guide: string): Schemas.TaskTypeVersion["content"] => ({
    ...{ name, description, guide, fields, tools, approval, priority, holdMinutes },
    ...{ paid, small, on },
  });
  const version = (change: Partial<Schemas.TaskTypeVersion>): Schemas.TaskTypeVersion => ({
    ...{ version: 1, content: content("Old guide"), changedBy: "u1", changedAt: 1_790_000_000_000 },
    ...{ finished: 0, changed: 0, turnedDown: 0, wentWrong: 0 },
    ...change,
  });
  const routes = (extra: Routes = {}) =>
    taskRoutes({
      [TYPES]: () => json(200, { items: [taskType({ version: 2 })], next: null, nextCursor: null }),
      [versionsOf(LOOK_UP)]: () =>
        json(200, {
          items: [
            version({ version: 2, content: content("New guide"), finished: 3, changed: 1 }),
            version({ finished: 40, changed: 10, turnedDown: 4, wentWrong: 2 }),
          ],
          next: null,
          nextCursor: null,
        }),
      ...extra,
    });
  const panel = async () => within(await screen.findByRole("region", { name: "How it does" }));

  it("CR-185 shows what became of each version's tasks, with shares only where there are enough", async () => {
    installNetwork(routes());
    renderAppAt(`/settings/task-types/${LOOK_UP}`);
    const rows = await (await panel()).findAllByRole("row");
    const cells = (at: number) =>
      within(rows[at] ?? document.body)
        .getAllByRole("cell")
        .slice(1)
        .map((cell) => cell.textContent);
    expect(cells(1)).toEqual(["3", "1", "0", "0", "In use"]);
    expect(cells(2)).toEqual(["40", "10 (25%)", "4 (10%)", "2 (5%)", "Use again"]);
    expect(await violations()).toEqual([]);
  });

  it("CR-185 going back saves the earlier content as the next version, and the form shows it", async () => {
    let now = taskType({ version: 2, guide: "New guide" });
    const network = installNetwork(
      routes({
        [TYPES]: () => json(200, { items: [now], next: null, nextCursor: null }),
        [CHANGE]: () => {
          now = taskType({ version: 3, guide: "Old guide" });
          return json(200, now);
        },
      }),
    );
    renderAppAt(`/settings/task-types/${LOOK_UP}`);
    const guide = () =>
      screen.getByRole<HTMLTextAreaElement>("textbox", { name: /Steps the agent follows/ });
    await userEvent.click(
      await (await panel()).findByRole("button", { name: "Use again: version 1" }),
    );
    await screen.findByText("Version 1 is in use again, as a new version.");
    expect(network.sent(CHANGE)[0]?.body).toEqual({ ...content("Old guide"), version: 2 });
    await waitFor(() => {
      expect(guide().value).toBe("Old guide");
    });
  });

  it("CR-185 asking for a suggestion opens its task, and nothing to learn is explained", async () => {
    let enough = false;
    installNetwork(
      routes({
        [IMPROVE]: () =>
          enough
            ? json(201, { task: task(), existing: false })
            : apiError(409, "task_type.nothing_to_learn"),
      }),
    );
    renderAppAt(`/settings/task-types/${LOOK_UP}`);
    const part = await panel();
    await userEvent.click(part.getByRole("button", { name: "Ask an agent for a suggestion" }));
    expect(await part.findByText(/There is nothing to learn from yet/)).toBeTruthy();
    enough = true;
    await userEvent.click(part.getByRole("button", { name: "Ask an agent for a suggestion" }));
    expect(await openTask()).toBeTruthy();
  });

  it("CR-185 someone who may not change types only reads the versions", async () => {
    installNetwork(routes({ [ACCESS]: () => access("drafts.read", "offers.read") }));
    renderAppAt(`/settings/task-types/${LOOK_UP}`);
    const part = await panel();
    expect(await part.findByText("In use")).toBeTruthy();
    expect(part.queryByRole("button")).toBeNull();
  });
});
