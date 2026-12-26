// Adding and editing a task (CR-185), from a scripted network.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API, installNetwork, json } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import { detail, LOOK_UP, REVIEW, task, TASK, taskRoutes } from "./fixtures/tasks.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

// Radix's Select asks for pointer capture, which jsdom does not have.
for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  Object.defineProperty(Element.prototype, name, { value: () => false });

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

describe("adding and editing a task", () => {
  const CREATE = `POST ${API}/v1/tasks`;

  it("CR-185 a task is added with its type's own priority until one is picked", async () => {
    const network = installNetwork(
      taskRoutes({ [CREATE]: () => json(201, { task: task(), existing: false }) }),
    );
    renderAppAt("/tasks");
    await userEvent.click(await screen.findByRole("button", { name: "Add a task" }));
    const form = within(await screen.findByRole("form", { name: "Add a task" }));
    await userEvent.type(form.getByLabelText("Title"), "Find their finance lead");
    await userEvent.type(form.getByLabelText("What to do"), "Name and role.");
    await userEvent.click(form.getByRole("checkbox", { name: /A prospect will see/ }));
    expect(await violations()).toEqual([]);
    await userEvent.click(form.getByRole("button", { name: "Add the task" }));
    await screen.findByText("Added. The next free agent takes it.");
    expect(network.sent(CREATE)[0]?.body).toEqual({
      type: LOOK_UP,
      title: "Find their finance lead",
      details: "Name and role.",
      forProspect: true,
    });
  });

  it("CR-185 the same work twice is not added, and that is said", async () => {
    installNetwork(taskRoutes({ [CREATE]: () => json(200, { task: task(), existing: true }) }));
    renderAppAt("/tasks");
    await userEvent.click(await screen.findByRole("button", { name: "Add a task" }));
    const form = within(await screen.findByRole("form", { name: "Add a task" }));
    await userEvent.type(form.getByLabelText("Title"), "Again");
    await userEvent.click(form.getByRole("button", { name: "Add the task" }));
    await screen.findByText(/already in the list, so nothing was added/);
  });

  it("CR-185 editing sends only what changed", async () => {
    const EDIT = `PATCH ${API}/v1/tasks/${REVIEW}`;
    const network = installNetwork(
      taskRoutes({
        [TASK]: () => json(200, detail({ status: "open", group: "waiting", agent: null })),
        [EDIT]: () => json(200, task()),
      }),
    );
    renderAppAt(`/tasks?task=${REVIEW}`);
    const sheet = await openTask();
    await userEvent.click(sheet.getByRole("button", { name: /More/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Edit the task" }));
    await userEvent.click(await sheet.findByRole("combobox", { name: "Priority" }));
    await userEvent.click(await screen.findByRole("option", { name: "Do first" }));
    await userEvent.click(sheet.getByRole("button", { name: "Save" }));
    await screen.findByText("Saved.");
    expect(network.sent(EDIT)[0]?.body).toEqual({ version: 4, priority: "top" });
  });

  it("CR-221 a person can say which page an answer is from, and the words on it", async () => {
    const FINISH = `POST ${API}/v1/tasks/${REVIEW}/finish`;
    const network = installNetwork(taskRoutes({ [FINISH]: () => json(200, task()) }));
    renderAppAt(`/tasks?task=${REVIEW}`);
    const sheet = await openTask();
    await userEvent.click(sheet.getByRole("button", { name: /More/ }));
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Change the result myself" }),
    );
    expect(sheet.queryByLabelText("Team size: the words on the page")).toBeNull();
    const page = await sheet.findByLabelText("Team size: the page it is from");
    await userEvent.type(page, "https://copperleaf.example/about");
    await userEvent.type(
      sheet.getByLabelText("Team size: the words on the page"),
      "We are 42 people",
    );
    expect(await violations()).toEqual([]);
    await userEvent.click(sheet.getByRole("button", { name: "Finish the task" }));
    expect(network.sent(FINISH)[0]?.body).toMatchObject({
      fields: [
        {
          name: "size",
          value: 42,
          source_url: "https://copperleaf.example/about",
          quote: "We are 42 people",
        },
      ],
    });
  });
});
