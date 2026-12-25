// CR-206: the tasks as a board: the four groups side by side, each card a
// link that opens its task, and the view remembered in this browser.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, installNetwork, json } from "./fixtures/fake-api.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import { idFor, listKey, task, taskRoutes } from "./fixtures/tasks.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
  window.localStorage.clear();
});

const HOUR_AGO = Date.now() - 60 * 60 * 1000;

const routes = () =>
  taskRoutes({
    [listKey("group=in_progress&page=1")]: () => apiError(500, "internal.error"),
    [listKey("group=waiting&page=1")]: () =>
      json(200, {
        items: [
          task({
            id: idFor("tsk", "7"),
            title: "Read their pricing page",
            group: "waiting",
            status: "open",
            agent: null,
            dueAt: HOUR_AGO,
          }),
        ],
        next: 2,
        nextCursor: "page2",
      }),
    [listKey("group=done&page=1")]: () => json(200, { items: [], next: null, nextCursor: null }),
  });

const column = async (name: string) => within(await screen.findByRole("region", { name }));

describe("the board of tasks (CR-206)", () => {
  it("CR-206 shows every group beside the others, with its count and its own state", async () => {
    installNetwork(routes());
    renderAppAt("/tasks?view=board");
    const needsYou = await column("Needs you");
    expect(await needsYou.findByText("Find the team size of Copperleaf")).toBeTruthy();
    expect(needsYou.getByRole("heading", { name: /Needs you\s*2/ })).toBeTruthy();
    const waiting = await column("Waiting");
    const card = await waiting.findByRole("link", { name: /Read their pricing page/ });
    expect(within(card).getByText("Overdue")).toBeTruthy();
    expect(waiting.getByRole("link", { name: "See all in the list" }).getAttribute("href")).toBe(
      "/tasks?view=list&group=waiting",
    );
    expect(await (await column("In progress")).findByText("That did not work.")).toBeTruthy();
    expect(await (await column("Done")).findByText("Nothing is done yet.")).toBeTruthy();
    const { violations } = await axe.run(document.body, {
      rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
    });
    expect(violations.map((each) => each.id)).toEqual([]);
  });

  it("CR-206 a card opens its task beside the board", async () => {
    installNetwork(routes());
    renderAppAt("/tasks?view=board");
    const needsYou = await column("Needs you");
    await userEvent.click(await needsYou.findByRole("link", { name: /Find the team size/ }));
    await screen.findByRole("dialog", { name: "Find the team size of Copperleaf" });
    expect(currentPath()).toContain("view=board");
    expect(currentPath()).toContain("task=tsk_");
  });

  it("CR-206 a person picks the list or the board, and this browser remembers it", async () => {
    installNetwork(routes());
    const { unmount } = renderAppAt("/tasks");
    await screen.findByRole("list", { name: "Tasks" });
    await userEvent.click(screen.getByRole("radio", { name: "Board" }));
    await column("Waiting");
    expect(currentPath()).toBe("/tasks?view=board");
    unmount();
    renderAppAt("/tasks");
    await column("Waiting");
    await userEvent.click(screen.getByRole("radio", { name: "List" }));
    await screen.findByRole("list", { name: "Tasks" });
    expect(currentPath()).toBe("/tasks?view=list");
  });
});
