// CR-189: a person an agent wrote no first email to, in the list of tasks.
import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { installNetwork, json } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import { NEEDS_YOU, task, taskRoutes } from "./fixtures/tasks.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

describe("a person an agent did not write to", () => {
  it("CR-189 a person an agent wrote no email to says why, not only Done", async () => {
    const skipped = task({ status: "done", skipped: "They closed the shop in May." });
    installNetwork(
      taskRoutes({
        [NEEDS_YOU]: () => json(200, { items: [skipped], next: null, nextCursor: null }),
      }),
    );
    renderAppAt("/tasks");
    const list = within(await screen.findByRole("list", { name: "Tasks" }));
    expect(list.getByText("Not written")).toBeTruthy();
    expect(
      list.getByText(
        "Claude wrote no email: They closed the shop in May. Reopen it to have one written.",
      ),
    ).toBeTruthy();
  });
});
