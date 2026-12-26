// Tasks that wait for other tasks (CR-185): the list says what a task waits
// for, the open task links to the others, and one can be added after it.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API, installNetwork, json } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import {
  ASKING,
  AT,
  detail,
  idFor,
  listKey,
  LOOK_UP,
  REVIEW,
  task,
  TASK,
  taskRoutes,
} from "./fixtures/tasks.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

// Radix's Select asks for pointer capture, which jsdom does not have.
for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  Object.defineProperty(Element.prototype, name, { value: () => false });

beforeEach(() => {
  resetSdk();
});

const waiting = {
  status: "blocked",
  blockedReason: "waits_for_task",
  group: "waiting",
  agent: null,
} as const;
const SAMPLE = { id: ASKING, title: "Make the sample", status: "taken" } as const;
const PRICES = { id: idFor("tsk", "4"), title: "Check the prices", status: "done" } as const;
const openTask = async () =>
  within(await screen.findByRole("dialog", { name: "Find the team size of Copperleaf" }));

describe("tasks that wait for others", () => {
  it("CR-185 a row names what it still waits for, and does not look like a problem", async () => {
    const rows = [
      task({ ...waiting, waitsFor: [SAMPLE, PRICES] }),
      task({ ...waiting, id: idFor("tsk", "5"), waitsFor: [PRICES] }),
    ];
    installNetwork(
      taskRoutes({
        [listKey("group=waiting&page=1")]: () =>
          json(200, { items: rows, next: null, nextCursor: null }),
      }),
    );
    renderAppAt("/tasks?group=waiting");
    const list = within(await screen.findByRole("list", { name: "Tasks" }));
    expect(list.getByText("Waits for: Make the sample.")).toBeTruthy();
    expect(list.getByText(/What it waited for is done/)).toBeTruthy();
    expect(list.getAllByText("Waiting")).toHaveLength(2);
    expect(list.queryByText("Held up")).toBeNull();
  });

  it("CR-185 the open task links to the others and says what it went on without", async () => {
    const history = detail()
      .history.slice(0, 1)
      .concat({
        version: 2,
        kind: "ready",
        attempt: 0,
        agent: null,
        userId: null,
        note: null,
        failed: false,
        answers: null,
        data: { without: [ASKING] },
        at: AT,
      });
    installNetwork(
      taskRoutes({
        [TASK]: () => json(200, detail({ waitsFor: [SAMPLE], neededBy: [PRICES], history })),
        [`GET ${API}/v1/tasks/${ASKING}`]: () =>
          json(200, detail({ id: ASKING, title: SAMPLE.title })),
      }),
    );
    renderAppAt(`/tasks?task=${REVIEW}`);
    const open = await openTask();
    const before = within(open.getByRole("region", { name: "Waits for" }));
    expect(open.getByRole("region", { name: "Tasks that need this one" })).toBeTruthy();
    expect(open.getByText("Without: Make the sample")).toBeTruthy();
    await userEvent.click(before.getByRole("link", { name: "Make the sample" }));
    expect(await screen.findByRole("dialog", { name: "Make the sample" })).toBeTruthy();
  });

  it("CR-185 a task can be added after the open one, with what to do if that one fails", async () => {
    const CREATE = `POST ${API}/v1/tasks`;
    const network = installNetwork(
      taskRoutes({ [CREATE]: () => json(201, { task: task(waiting), existing: false }) }),
    );
    renderAppAt(`/tasks?task=${REVIEW}`);
    await userEvent.click((await openTask()).getByRole("button", { name: "More" }));
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Add a task that waits for this" }),
    );
    const form = within(await screen.findByRole("form", { name: "Add a task" }));
    expect(
      form.getByText(/It starts when "Find the team size of Copperleaf" is done/),
    ).toBeTruthy();
    await userEvent.type(form.getByLabelText("Title"), "Compare them with us");
    await userEvent.click(form.getByRole("combobox", { name: "If that task does not work out" }));
    await userEvent.click(await screen.findByRole("option", { name: "Go on without it" }));
    await userEvent.click(form.getByRole("button", { name: "Add the task" }));
    await screen.findByText("Added. It starts when the other task is done.");
    expect(network.sent(CREATE)[0]?.body).toEqual({
      type: LOOK_UP,
      title: "Compare them with us",
      details: "",
      waitsFor: { taskIds: [REVIEW], ifItFails: "go_on" },
    });
    await openTask();
  });
});
