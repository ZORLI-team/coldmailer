// CR-126: Home as the guide in jsdom against a scripted network: each step
// says why, how long and what to have ready; calibration is a step; a
// reviewer, someone with no workspace yet and the instance admin each see
// what they can do next; and the "you're set up" moment. Fake values only.
import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { API, apiError, installNetwork, json, SESSION } from "./fixtures/fake-api.ts";
import {
  calibration,
  emptyWorkspace,
  HOME,
  MCP_ENDPOINT,
  openHome,
  readyWorkspace,
  resetHome,
  violations,
  taskAgents,
} from "./fixtures/home-page.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { setSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(resetHome.before);
afterEach(resetHome.after);

describe("Home as the guide", () => {
  it("CR-126 the next step says why, how long and what to have ready", async () => {
    installNetwork(emptyWorkspace({ [HOME.agents]: () => json(200, taskAgents(true)) }));
    await openHome();
    const next = screen.getByRole("region", { name: "Next step · 2 of 10" });
    expect(within(next).getByText("Why")).toBeTruthy();
    expect(within(next).getByText(/^Cold emails go out from a real mailbox/)).toBeTruthy();
    expect(within(next).getByText("Takes")).toBeTruthy();
    expect(within(next).getByText(/^About 5 minutes/)).toBeTruthy();
    expect(within(next).getByText("Have ready")).toBeTruthy();
    expect(within(next).getByText(/Google needs a provider app first/)).toBeTruthy();
    const setup = screen.getByRole("region", { name: "Setup" });
    // The offer, the companies and the schedule take about 5 minutes each.
    expect(within(setup).getAllByText("About 5 minutes.")).toHaveLength(3);
    expect(within(setup).getByText(/^Research 10 sample companies with your persona/)).toBeTruthy();
    expect(await violations()).toEqual([]);
  });

  it("CR-253 an agent that only ran by hand leaves one step: put it on a schedule", async () => {
    installNetwork(readyWorkspace({ [HOME.agents]: () => json(200, taskAgents(true)) }));
    renderAppAt("/");
    const next = await screen.findByRole("region", { name: "Next step · 8 of 10" });
    expect(within(next).getByRole("heading", { name: "Keep your agent running" })).toBeTruthy();
    expect(within(next).getByRole("link", { name: "Set up a schedule" }).getAttribute("href")).toBe(
      "/settings/connect-agent#keep-running",
    );
    expect(within(next).getByText(/^Set up a task that repeats every hour/)).toBeTruthy();
  });

  it("CR-126 calibration is a step, started from the first persona", async () => {
    installNetwork(readyWorkspace({ [HOME.calibration]: () => json(200, calibration(null)) }));
    renderAppAt("/");
    const next = await screen.findByRole("region", { name: "Next step · 9 of 10" });
    expect(within(next).getByRole("heading", { name: "Calibrate your persona" })).toBeTruthy();
    expect(
      within(next).getByText(/^Research 10 sample companies with Agency finance lead/),
    ).toBeTruthy();
    expect(within(next).getByRole("link", { name: "Calibrate" }).getAttribute("href")).toBe(
      "/personas/per_1#calibration",
    );
    expect(
      within(next).getByText(/start calibration for my persona Agency finance lead/),
    ).toBeTruthy();
  });

  it("CR-126 calibration waits while sample companies are unmarked", async () => {
    installNetwork(readyWorkspace({ [HOME.calibration]: () => json(200, calibration(1)) }));
    renderAppAt("/");
    const next = await screen.findByRole("region", { name: "Next step · 9 of 10" });
    expect(within(next).getByText("1 of 2 sample companies marked.")).toBeTruthy();
    expect(within(next).getByRole("link", { name: "Mark the rest" })).toBeTruthy();
  });

  it("CR-126 a calibration that cannot be read leaves its step unchecked", async () => {
    installNetwork(
      readyWorkspace({ [HOME.calibration]: () => apiError(404, "persona.not_found") }),
    );
    renderAppAt("/");
    const next = await screen.findByRole("region", { name: "Next step · 9 of 10" });
    expect(within(next).getByText("Check this step")).toBeTruthy();
  });

  it("CR-225 personas that cannot be read leave their own steps unchecked, never Home waiting", async () => {
    installNetwork(readyWorkspace({ [HOME.personas]: () => apiError(500, "internal.error") }));
    renderAppAt("/");
    expect((await screen.findAllByText("Check this step")).length).toBeGreaterThan(0);
    expect(screen.queryByText("Checking what is set up")).toBeNull();
  });

  it("CR-126 a reviewer, whose role connects no mailbox, is told they are set up and where they work", async () => {
    installNetwork(
      emptyWorkspace({
        [HOME.access]: () =>
          json(200, {
            access: { role: "reviewer", isOwner: false, permissions: ["drafts.approve"] },
          }),
      }),
    );
    renderAppAt("/");
    await screen.findByRole("heading", { level: 1, name: "You're set up" });
    expect(screen.queryByRole("region", { name: "Setup" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Connect a mailbox" })).toBeNull();
    expect(screen.getByRole("link", { name: "Open Review" }).getAttribute("href")).toBe("/review");
    expect(screen.getByText(/You approve first emails in Review/)).toBeTruthy();
  });

  it("CR-126 signed in with no workspace yet, Home says how to make the first one", async () => {
    setSdk({ currentWorkspace: null, workspaces: [] });
    installNetwork(emptyWorkspace());
    renderAppAt("/");
    await screen.findByRole("heading", { level: 1, name: "Create your first workspace" });
    const how = screen.getByRole("region", { name: "How to make it" });
    expect(within(how).getAllByRole("listitem")).toHaveLength(3);
    expect(screen.queryByText("Checking what is set up")).toBeNull();
  });

  it("CR-126 the instance admin is sent straight to set up agent sign-in", async () => {
    installNetwork(
      emptyWorkspace({
        [`GET ${API}/v1/auth/session`]: () =>
          json(200, { session: { ...SESSION, instanceAdmin: true } }),
        [HOME.connection]: () =>
          json(200, {
            endpoint: MCP_ENDPOINT,
            ready: false,
            problem: { code: "mcp.agent_client_not_configured", message: "No agent client." },
          }),
      }),
    );
    await openHome();
    const card = screen.getByRole("region", { name: "Work with your AI agent" });
    const link = await within(card).findByRole("link", { name: "Set up agent sign-in" });
    expect(link.getAttribute("href")).toBe("/settings/deployment#deployment-mcp");
    expect(within(card).getByText(/As the instance admin/)).toBeTruthy();
  });

  it("CR-126 every step done after a launch: you're set up, what happens from here, and the guides to reopen", async () => {
    installNetwork(readyWorkspace());
    renderAppAt("/");
    await screen.findByRole("heading", { level: 1, name: "Your workspace is ready to send" });
    const ready = screen.getByRole("region", { name: "You're set up" });
    expect(within(ready).getAllByRole("listitem")).toHaveLength(3);
    expect(within(ready).getByRole("link", { name: "Open Results" }).getAttribute("href")).toBe(
      "/results",
    );
    const guides = screen.getByRole("region", { name: "Guides" });
    expect(
      within(guides)
        .getByRole("link", { name: /Getting started, step by step/ })
        .getAttribute("href"),
    ).toMatch(/docs\/guide\/getting-started\.md$/);
    expect(
      within(guides)
        .getByRole("link", { name: /Working with your AI agent/ })
        .getAttribute("href"),
    ).toMatch(/docs\/guide\/working-with-your-agent\.md$/);
  });
});
