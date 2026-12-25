// Agents at work, and task types in Settings (CR-185): pausing all, one's
// own and one agent, choosing what an agent may take, and changing, adding,
// switching off and pausing a type, from a scripted network.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ACCESS } from "./fixtures/attributes.ts";
import { API, apiError, installNetwork, json } from "./fixtures/fake-api.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import {
  access,
  AGENTS,
  agents,
  idFor,
  LOOK_UP,
  MAKE,
  PAUSE,
  taskRoutes,
  taskType,
  TYPES,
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

const NO_PAUSE = { workspace: false, types: [], people: [] };

describe("the agents at work", () => {
  it("CR-185 shows who works on what, whose it is and why one is paused", async () => {
    installNetwork(taskRoutes());
    renderAppAt("/tasks?tab=agents");
    const list = within(await screen.findByRole("list", { name: "Agents" }));
    expect(list.getByRole("link", { name: "Research Harbor Labs" }).getAttribute("href")).toBe(
      `/tasks?tab=agents&task=${idFor("tsk", "3")}`,
    );
    expect(
      list.getByText(/Connected by you, last seen .*, 3 done today, 1 sent back/),
    ).toBeTruthy();
    expect(list.getByText(/Paused after too many tries that did not work/)).toBeTruthy();
    expect(await list.findByText("Only does: Make something")).toBeTruthy();
    expect(await violations()).toEqual([]);
  });

  it("CR-185 pausing all agents asks first, then says it everywhere", async () => {
    let paused = false;
    const network = installNetwork(
      taskRoutes({
        [AGENTS]: () => json(200, agents({ workspace: paused })),
        [PAUSE]: () => {
          paused = true;
          return json(200, { ...NO_PAUSE, workspace: true });
        },
      }),
    );
    renderAppAt("/tasks?tab=agents");
    await userEvent.click(await screen.findByRole("button", { name: "Pause all agents" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Pause all agents?" }));
    expect(network.sent(PAUSE)).toEqual([]);
    await userEvent.click(dialog.getByRole("button", { name: "Pause all agents" }));
    await screen.findByRole("button", { name: "Let agents work again" });
    expect(network.sent(PAUSE)[0]?.body).toEqual({ scope: "workspace", paused: true });
    await userEvent.click(screen.getByRole("link", { name: "Tasks", current: false }));
    expect(await screen.findByText(/No new tasks are given out/)).toBeTruthy();
  });

  it("CR-185 pauses one's own agents and one agent, and resumes a person's and a type", async () => {
    const network = installNetwork(
      taskRoutes({
        [AGENTS]: () => json(200, agents({ people: ["u2"], types: [MAKE] })),
        [PAUSE]: () => json(200, NO_PAUSE),
      }),
    );
    renderAppAt("/tasks?tab=agents");
    await screen.findByText("“Make something” is paused.");
    expect(screen.getByText("Agents of Someone on the team are paused.")).toBeTruthy();
    for (const name of ["Pause my agents", "Pause Claude", "Resume ChatGPT"]) {
      const sent = network.sent(PAUSE).length;
      await userEvent.click(screen.getByRole("button", { name }));
      await waitFor(() => {
        expect(network.sent(PAUSE)).toHaveLength(sent + 1);
      });
    }
    for (const button of screen.getAllByRole("button", { name: "Resume" }))
      await userEvent.click(button);
    await waitFor(() => {
      expect(network.sent(PAUSE).map(({ body }) => body)).toEqual([
        { scope: "person", paused: true },
        { scope: "agent", id: idFor("wrk", "1"), paused: true },
        { scope: "agent", id: idFor("wrk", "2"), paused: false },
        { scope: "person", id: "u2", paused: false },
        { scope: "type", id: MAKE, paused: false },
      ]);
    });
  });

  it("CR-185 limits an agent to some types, and to none in particular again", async () => {
    const LIMIT = `PUT ${API}/v1/task-agents/${idFor("wrk", "2")}/types`;
    const network = installNetwork(taskRoutes({ [LIMIT]: () => json(200, agents()) }));
    renderAppAt("/tasks?tab=agents");
    const choose = async (type: string) => {
      await userEvent.click(
        await screen.findByRole("button", { name: "Choose its tasks: ChatGPT" }),
      );
      const dialog = within(
        await screen.findByRole("dialog", { name: "Choose the tasks of ChatGPT" }),
      );
      await userEvent.click(dialog.getByRole("checkbox", { name: type }));
      await userEvent.click(dialog.getByRole("button", { name: "Save" }));
      await waitFor(() => {
        expect(screen.queryByRole("dialog")).toBeNull();
      });
    };
    await choose("Look something up");
    await choose("Make something");
    expect(network.sent(LIMIT).map(({ body }) => body)).toEqual([
      { typeIds: [MAKE, LOOK_UP] },
      { typeIds: null },
    ]);
  });

  it("CR-185 without agents it says how to connect one and what to ask it", async () => {
    installNetwork(
      taskRoutes({
        [AGENTS]: () => json(200, { items: [], pauses: NO_PAUSE }),
        [ACCESS]: () => access("resources.read"),
      }),
    );
    renderAppAt("/tasks?tab=agents");
    await screen.findByRole("heading", { name: "No agent is working right now" });
    const main = within(screen.getByRole("main"));
    expect(main.getByRole("link", { name: "Connect an agent" })).toBeTruthy();
    expect(screen.getByText(/do_tasks tool/)).toBeTruthy();
    // Someone who may only read cannot pause.
    expect(screen.queryByRole("button", { name: "Pause all agents" })).toBeNull();
  });
});

describe("task types in Settings", () => {
  const CHANGE = `PATCH ${API}/v1/task-types/${LOOK_UP}`;
  const CREATE = `POST ${API}/v1/task-types`;

  it("CR-185 lists the types with who approves, and switches one off", async () => {
    let on = true;
    const network = installNetwork(
      taskRoutes({
        [AGENTS]: () => json(200, agents({ types: [LOOK_UP] })),
        [TYPES]: () => json(200, { items: [taskType({ on })], next: null, nextCursor: null }),
        [CHANGE]: () => {
          on = false;
          return json(200, taskType({ on }));
        },
      }),
    );
    renderAppAt("/settings/task-types");
    await screen.findByText("A person approves what a prospect will see, 1 field to fill in");
    expect(await screen.findByText("Paused")).toBeTruthy();
    await userEvent.click(screen.getByRole("switch", { name: "On: Look something up" }));
    await screen.findByText(/Look something up is off/);
    expect(network.sent(CHANGE)[0]?.body).toEqual({ version: 1, on: false });
    expect(await violations()).toEqual([]);
  });

  it("CR-185 changes a type: a new field gets a name, the others keep theirs", async () => {
    const network = installNetwork(taskRoutes({ [CHANGE]: () => json(200, taskType()) }));
    renderAppAt(`/settings/task-types/${LOOK_UP}`);
    const first = within(await screen.findByRole("group", { name: "Field 1: Answer" }));
    await userEvent.clear(first.getByLabelText("Label"));
    await userEvent.type(first.getByLabelText("Label"), "What you found");
    await userEvent.click(screen.getByRole("button", { name: "Add a field" }));
    const second = within(screen.getByRole("group", { name: "Field 2" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(second.getByText("Fill this in.")).toBeTruthy();
    expect(network.sent(CHANGE)).toEqual([]);
    await userEvent.type(second.getByLabelText("Label"), "Answer");
    await userEvent.click(second.getByText("More checks"));
    await userEvent.type(second.getByLabelText("Must not mention"), "competitor{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "Move up: field 2" }));
    expect(await violations()).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText(/Tasks nobody has started yet use it/);
    expect(network.sent(CHANGE)[0]?.body).toMatchObject({
      version: 1,
      name: "Look something up",
      holdMinutes: 30,
      fields: [
        // "answer" is taken by the first field, whose answers are kept by that name.
        {
          name: "answer_2",
          label: "Answer",
          kind: "text",
          required: true,
          source: false,
          mustNotInclude: ["competitor"],
        },
        { name: "answer", label: "What you found", source: true, maxWords: 100 },
      ],
    });
    expect(currentPath()).toBe("/settings/task-types");
  });

  it("CR-185 a change someone else made first is refused, not overwritten", async () => {
    installNetwork(taskRoutes({ [CHANGE]: () => apiError(409, "task_type.changed") }));
    renderAppAt(`/settings/task-types/${LOOK_UP}`);
    await userEvent.click(await screen.findByRole("button", { name: "Save" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Someone changed this task type",
    );
  });

  it("CR-185 adds a type, and says what is missing first", async () => {
    const network = installNetwork(
      taskRoutes({ [CREATE]: () => json(201, taskType({ name: "Check a site" })) }),
    );
    renderAppAt("/settings/task-types/new");
    await userEvent.click(await screen.findByRole("button", { name: "Add the type" }));
    expect((await screen.findByRole("alert")).textContent).toContain("still need you");
    await userEvent.type(screen.getByLabelText("Name"), "Check a site");
    await userEvent.type(screen.getByLabelText("Steps the agent follows"), "Open it.");
    await userEvent.type(screen.getByLabelText("Label"), "Size (people)");
    await userEvent.clear(screen.getByLabelText("Minutes an agent may go quiet"));
    await userEvent.type(screen.getByLabelText("Minutes an agent may go quiet"), "900");
    expect(screen.getByText("A whole number from 1 to 480.")).toBeTruthy();
    await userEvent.clear(screen.getByLabelText("Minutes an agent may go quiet"));
    await userEvent.type(screen.getByLabelText("Minutes an agent may go quiet"), "45");
    await userEvent.click(screen.getByRole("button", { name: "Add the type" }));
    await screen.findByText("Check a site is added.");
    expect(network.sent(CREATE)[0]?.body).toEqual({
      name: "Check a site",
      description: "",
      guide: "Open it.",
      tools: [],
      approval: "always",
      priority: "normal",
      paid: false,
      small: false,
      holdMinutes: 45,
      fields: [
        {
          name: "size_people",
          label: "Size (people)",
          kind: "text",
          required: true,
          source: false,
        },
      ],
    });
  });

  it("CR-185 pauses a type from its own page", async () => {
    const network = installNetwork(taskRoutes({ [PAUSE]: () => json(200, NO_PAUSE) }));
    renderAppAt(`/settings/task-types/${LOOK_UP}`);
    await userEvent.click(await screen.findByRole("button", { name: "Pause this type" }));
    await screen.findByText(/No agent gets a task of this type/);
    expect(network.sent(PAUSE)[0]?.body).toEqual({ scope: "type", id: LOOK_UP, paused: true });
  });
});
