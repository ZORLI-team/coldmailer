// The Tasks screen (CR-185): the groups, one task with its sources and
// history, and every decision a person takes, from a scripted network.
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
  ASKING,
  asking,
  DECIDE,
  detail,
  FINISH,
  listKey,
  MAKE,
  NEEDS_YOU,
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

async function violations(): Promise<string[]> {
  const result = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

const openTask = async () =>
  within(await screen.findByRole("dialog", { name: "Find the team size of Copperleaf" }));

describe("the list of tasks", () => {
  it("CR-185 opens on what needs a person and says why each task waits", async () => {
    installNetwork(taskRoutes());
    renderAppAt("/tasks");
    const list = within(await screen.findByRole("list", { name: "Tasks" }));
    expect(list.getByText("Claude finished it. Approve it, or say what to change.")).toBeTruthy();
    expect(
      list.getByText("Claude needs to know something first: Which template do you want?"),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Needs you 2" }).ariaPressed).toBe("true");
    const menu = screen.getByRole("navigation", { name: "Main" });
    expect(within(menu).getByRole("link", { name: /Tasks.*2 need you/ })).toBeTruthy();
    expect(await violations()).toEqual([]);
  });

  it("CR-186 says when work waits and no agent is running, with the prompt that starts one", async () => {
    installNetwork(
      taskRoutes({ [AGENTS]: () => json(200, { ...agents(), connected: false, waiting: 2 }) }),
    );
    renderAppAt("/tasks");
    await screen.findByText("No agent is running");
    expect(screen.getByText(/^2 tasks are waiting\./)).toBeTruthy();
    const main = within(screen.getByRole("main"));
    expect(main.getByRole("button", { name: "Copy prompt" })).toBeTruthy();
    expect(main.getByRole("link", { name: "Connect an agent" }).getAttribute("href")).toBe(
      "/settings/connect-agent",
    );
    expect(await violations()).toEqual([]);
  });

  it("CR-185 CR-237 a group and a type are in the address, and Show more adds the next page", async () => {
    const waiting = { group: "waiting", status: "open", agent: null } as const;
    installNetwork(
      taskRoutes({
        [listKey("group=waiting")]: () =>
          json(200, {
            items: [task({ ...waiting, title: "First", priority: "top", tools: ["browser"] })],
            next: 2,
            nextCursor: "page2",
          }),
        [listKey("group=waiting&cursor=page2")]: () =>
          json(200, {
            items: [task({ ...waiting, title: "Second" })],
            next: null,
            nextCursor: null,
          }),
        [listKey(`group=waiting&typeId=${MAKE}`)]: () =>
          json(200, { items: [], next: null, nextCursor: null }),
      }),
    );
    renderAppAt("/tasks");
    await userEvent.click(await screen.findByRole("button", { name: "Waiting 60" }));
    await screen.findByText("First");
    expect(screen.getByText("Waits for an agent with: browser.")).toBeTruthy();
    expect(screen.getByText("Look something up, Do first")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Show more tasks" }));
    await screen.findByText("Second");
    expect(screen.getByText("First")).toBeTruthy();
    expect(currentPath()).toBe("/tasks?group=waiting");
    await userEvent.click(screen.getByRole("combobox", { name: "Type" }));
    await userEvent.click(await screen.findByRole("option", { name: "Make something" }));
    await screen.findByRole("heading", { name: "No tasks are waiting" });
    expect(currentPath()).toBe(`/tasks?group=waiting&type=${MAKE}`);
  });

  it("CR-185 a list that cannot be read says so and how to report it", async () => {
    installNetwork(taskRoutes({ [NEEDS_YOU]: () => apiError(403, "auth.forbidden") }));
    renderAppAt("/tasks");
    expect((await screen.findByRole("alert")).textContent).toContain("Your role can read tasks");
  });
});

describe("one task", () => {
  it("CR-185 a link to a task opens it with its answers, sources and history", async () => {
    installNetwork(taskRoutes());
    renderAppAt(`/tasks?task=${REVIEW}`);
    const sheet = await openTask();
    const result = within(sheet.getByRole("region", { name: "Result" }));
    expect(result.getByText("42")).toBeTruthy();
    expect(result.getByText("We are a team of 42")).toBeTruthy();
    expect(result.getByText("The quote is on the page")).toBeTruthy();
    const source = result.getByRole("link", { name: /Source: copperleaf.example/ });
    expect(source.getAttribute("href")).toBe("https://www.copperleaf.example/about");
    // What an agent wrote is never a link unless it is a page.
    expect(result.getByText("javascript:alert(1)").closest("a")).toBeNull();
    expect(result.getByText(/Not checked: the page could not be opened/)).toBeTruthy();
    expect(result.getByRole("cell", { name: "Leeds" })).toBeTruthy();
    expect(result.getByText("Looked for, and not found")).toBeTruthy();
    expect(result.getByText("Not filled in")).toBeTruthy();
    const history = within(sheet.getByRole("region", { name: "History" }));
    expect(history.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      expect.stringContaining("Claude handed in the result for approval"),
      expect.stringContaining("Claude sent a result that needs fixing"),
      expect.stringContaining("Claude took the task"),
      expect.stringContaining("You added the task"),
    ]);
    expect(history.getByText("Fields: Team size")).toBeTruthy();
    expect(await violations()).toEqual([]);
    await userEvent.click(sheet.getByRole("button", { name: "Close" }));
    expect(currentPath()).toBe("/tasks");
  });

  it("CR-185 approving sends the version that was read and closes the task", async () => {
    const network = installNetwork(taskRoutes({ [DECIDE]: () => json(200, task()) }));
    renderAppAt(`/tasks?task=${REVIEW}`);
    await userEvent.click((await openTask()).getByRole("button", { name: "Approve and close" }));
    await screen.findByText("Approved.");
    expect(network.sent(DECIDE).map(({ body }) => body)).toEqual([
      { action: "approve", version: 4 },
    ]);
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  it("CR-185 asking for changes and rejecting need a note", async () => {
    const network = installNetwork(taskRoutes({ [DECIDE]: () => json(200, task()) }));
    renderAppAt(`/tasks?task=${REVIEW}`);
    const sheet = await openTask();
    await userEvent.click(sheet.getByRole("button", { name: "Ask for changes" }));
    const send = () => sheet.getByRole<HTMLButtonElement>("button", { name: "Ask for changes" });
    expect(send().disabled).toBe(true);
    await userEvent.type(sheet.getByLabelText("What should change?"), " Use the 2026 page ");
    await userEvent.click(send());
    await screen.findByText(/Sent back with your note/);
    expect(network.sent(DECIDE)[0]?.body).toEqual({
      action: "ask_changes",
      version: 4,
      note: "Use the 2026 page",
    });
  });

  it("CR-185 a decision on a task that changed is refused, and the task is read again", async () => {
    let version = 4;
    const network = installNetwork(
      taskRoutes({
        [TASK]: () => json(200, detail({ version })),
        [DECIDE]: () => {
          if (version === 5) return json(200, task());
          version = 5;
          return apiError(409, "task.changed");
        },
      }),
    );
    renderAppAt(`/tasks?task=${REVIEW}`);
    const sheet = await openTask();
    await userEvent.click(sheet.getByRole("button", { name: "Approve and open next" }));
    expect((await sheet.findByRole("alert")).textContent).toContain(
      "This task changed while you had it open",
    );
    await waitFor(() => {
      expect(network.sent(TASK).length).toBeGreaterThan(1);
    });
    await userEvent.click(sheet.getByRole("button", { name: "Approve and open next" }));
    await screen.findByText("Approved.");
    expect(network.sent(DECIDE).at(-1)?.body).toEqual({ action: "approve", version: 5 });
  });

  it("CR-185 an agent's question is answered with a note, which gives the task out again", async () => {
    const ANSWER = `POST ${API}/v1/tasks/${ASKING}/decision`;
    const network = installNetwork(
      taskRoutes({
        [`GET ${API}/v1/tasks/${ASKING}`]: () =>
          json(200, detail({ ...asking, answers: {}, history: [] })),
        [ANSWER]: () => json(200, asking),
      }),
    );
    renderAppAt("/tasks");
    await userEvent.click(await screen.findByRole("link", { name: /Make a sample for Northwind/ }));
    const sheet = within(await screen.findByRole("dialog", { name: asking.title }));
    expect(sheet.getByText("Nothing has been handed in yet.")).toBeTruthy();
    await userEvent.click(sheet.getByRole("button", { name: "Answer the agent" }));
    await userEvent.type(sheet.getByLabelText("What should the agent know?"), "The blue one");
    await userEvent.click(sheet.getByRole("button", { name: "Answer the agent" }));
    await screen.findByText(/Back in the list/);
    expect(network.sent(ANSWER)[0]?.body).toEqual({
      action: "try_again",
      version: 7,
      note: "The blue one",
    });
  });

  it("CR-185 a person corrects a result: only what they changed is sent", async () => {
    const network = installNetwork(
      taskRoutes({
        [FINISH]: () =>
          apiError(422, "task.result_needs_fixing", { issues: ["notes: At most 20 words"] }),
      }),
    );
    renderAppAt(`/tasks?task=${REVIEW}`);
    const sheet = await openTask();
    await userEvent.click(sheet.getByRole("button", { name: /More/ }));
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Change the result myself" }),
    );
    const size = await sheet.findByLabelText<HTMLInputElement>("Team size");
    expect(size.value).toBe("42");
    await userEvent.clear(size);
    await userEvent.click(sheet.getByRole("button", { name: "Finish the task" }));
    expect(sheet.getByText("Fill this in.")).toBeTruthy();
    await userEvent.type(size, "many");
    expect(sheet.getByText("This does not fit yet.")).toBeTruthy();
    expect(network.sent(FINISH)).toEqual([]);
    await userEvent.clear(size);
    await userEvent.type(size, "1,240");
    const offices = sheet.getByLabelText<HTMLTextAreaElement>("Offices");
    expect(offices.value).toBe("Leeds | 30");
    await userEvent.type(offices, "\nYork | 12");
    await userEvent.clear(sheet.getByLabelText("Careers page"));
    await userEvent.type(sheet.getByLabelText("Notes"), "From their own page");
    expect(await violations()).toEqual([]);
    await userEvent.click(sheet.getByRole("button", { name: "Finish the task" }));
    expect((await sheet.findByRole("alert")).textContent).toContain("Some answers do not fit yet");
    expect(network.sent(FINISH)[0]?.body).toEqual({
      version: 4,
      fields: [
        { name: "size", value: 1240 },
        { name: "page", not_found: true },
        {
          name: "offices",
          value: [
            { City: "Leeds", People: 30 },
            { City: "York", People: 12 },
          ],
        },
        { name: "notes", value: "From their own page" },
      ],
    });
    // The field the API refused is the one marked.
    const notes = sheet.getByLabelText("Notes");
    expect(notes.getAttribute("aria-invalid")).toBe("true");
    expect(sheet.getByLabelText("Team size").getAttribute("aria-invalid")).toBeNull();
  });

  it("CR-185 someone who may only read sees the task without decisions", async () => {
    installNetwork(taskRoutes({ [ACCESS]: () => access("resources.read") }));
    renderAppAt(`/tasks?task=${REVIEW}`);
    const sheet = await openTask();
    await sheet.findByText("Your role can read tasks but not decide on them.");
    expect(sheet.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add a task", hidden: true })).toBeNull();
  });

  it("CR-185 a task that is not there says so", async () => {
    installNetwork(taskRoutes({ [TASK]: () => apiError(404, "task.not_found") }));
    renderAppAt(`/tasks?task=${REVIEW}`);
    const sheet = within(await screen.findByRole("dialog", { name: "Task" }));
    expect((await sheet.findByRole("alert")).textContent).toContain("not here any more");
  });
});
