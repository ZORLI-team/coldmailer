// Keep the agent running (CR-253): the steps for each app on Connect an agent,
// when a scheduled run was last here, and the notice on Tasks that leads there.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  API,
  installNetwork,
  json,
  readyRoutes,
  SESSION,
  type Routes,
} from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk, setSdk, WORKSPACES } from "./fixtures/sdk.ts";
import { AGENTS, agents, taskRoutes } from "./fixtures/tasks.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
  setSdk({ currentWorkspace: WORKSPACES[0] ?? null });
});

const routes = (): Routes => ({
  ...readyRoutes(),
  [`GET ${API}/v1/auth/session`]: () => json(200, { session: SESSION }),
  [`GET ${API}/v1/mcp/connection`]: () =>
    json(200, { endpoint: `${API}/mcp`, ready: true, problem: null }),
  [AGENTS]: () => json(200, agents()),
});

async function openScreen(): Promise<void> {
  renderAppAt("/settings/connect-agent");
  await screen.findByRole("heading", { level: 1, name: "Connect an agent" });
}

function copySpy() {
  const writeText = vi.fn(() => Promise.resolve());
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  return writeText;
}

async function violations(): Promise<string[]> {
  const found = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return found.violations.map((violation) => violation.id);
}

describe("keep the agent running", () => {
  it("CR-253 says how each app keeps the agent running, with the prompt a scheduled run starts from", async () => {
    installNetwork(routes());
    await openScreen();
    const keep = within(screen.getByRole("region", { name: "Keep it running" }));
    expect(await keep.findByText("No scheduled run yet")).toBeTruthy();
    expect(keep.getByText(/let Claude use do_tasks without asking/)).toBeTruthy();
    expect(
      keep
        .getByRole("link", { name: "Open Claude's schedule (opens in a new tab)" })
        .getAttribute("href"),
    ).toBe("https://claude.ai/scheduled-task");
    const writeText = copySpy();
    await userEvent.click(keep.getByRole("button", { name: "Copy scheduled prompt" }));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("set scheduled to true"));
    for (const [name, words] of [
      ["ChatGPT", /ChatGPT may stop a scheduled run to ask/],
      ["Cursor", /add an automation that runs on a schedule/],
      ["Other", /Use your app's own scheduler/],
    ] as const) {
      await userEvent.click(screen.getByRole("tab", { name }));
      expect(keep.getByText(words)).toBeTruthy();
      expect(keep.queryByRole("link")).toBeNull();
    }
    expect(await violations()).toEqual([]);
  });

  it("CR-253 shows when a scheduled run was last here", async () => {
    const lastScheduledAt = Date.now() - 125 * 60 * 1000;
    installNetwork({
      ...routes(),
      [AGENTS]: () => json(200, { ...agents(), lastScheduledAt }),
    });
    await openScreen();
    expect(await screen.findByText("Last scheduled run: 2 hours ago")).toBeTruthy();
  });

  it("CR-253 work that waits for a connected agent leads to its schedule, and says when that last ran", async () => {
    let lastScheduledAt: number | null = null;
    installNetwork(
      taskRoutes({ [AGENTS]: () => json(200, { ...agents(), waiting: 2, lastScheduledAt }) }),
    );
    const { unmount } = renderAppAt("/tasks");
    const link = await screen.findByRole("link", { name: "Run it on a schedule" });
    expect(link.getAttribute("href")).toBe("/settings/connect-agent#keep-running");
    unmount();
    lastScheduledAt = Date.now() - 305 * 60 * 1000;
    renderAppAt("/tasks");
    expect(await screen.findByRole("link", { name: "Check its schedule" })).toBeTruthy();
    expect(screen.getByText(/The last scheduled run was 5 hours ago\./)).toBeTruthy();
  });
});
