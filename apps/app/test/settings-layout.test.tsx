// T-095: the settings screens in the redesign (CR-114; boards Deployment,
// ConnectAgent and Review) in jsdom: the settings page's groups under the
// page header, BuildBase's own screens opened through the SDK, every
// settings screen's way back and page header, the deployment screen's Test
// all in the header and each section's Test in its head, and the recent
// sign-in explanation and return (CR-117). Fake values only.
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API, apiError, installNetwork, json, readyRoutes } from "./fixtures/fake-api.ts";
import {
  openScreen,
  routes as deploymentRoutes,
  SAVE_AGENT_CLIENT,
  section,
  violations,
} from "./fixtures/deployment.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk, sdkActions, setSdk, WORKSPACES } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
  setSdk({ currentWorkspace: WORKSPACES[0] ?? null });
  window.sessionStorage.clear();
});

/** The page header of the open screen: its title, why, and actions. */
function pageHead(): HTMLElement {
  const head = screen.getByRole("heading", { level: 1 }).closest(".ce-app-page-head");
  if (!(head instanceof HTMLElement)) throw new Error("no page header");
  return head;
}

describe("the settings page", () => {
  it("T-095 has the page header, then each group as a heading over a card of rows", async () => {
    installNetwork(deploymentRoutes());
    renderAppAt("/settings");
    await screen.findByRole("heading", { level: 1, name: "Settings" });
    expect(within(pageHead()).getByText(/Your account, this workspace/)).toBeTruthy();
    await screen.findByRole("region", { name: "This instance" });
    const groups = screen
      .getAllByRole("heading", { level: 2 })
      .map((heading) => heading.textContent);
    expect(groups).toEqual([
      "Your account",
      "This workspace",
      "Mailboxes",
      "Sending",
      "Tracking",
      "Notifications",
      "Replies",
      "Finding prospects",
      "CRM",
      "Attributes",
      "Agents and API keys",
      "AI",
      "Appearance",
      "This instance",
    ]);
    expect(await violations()).toEqual([]);
  });

  it("T-095 Agents and API keys leads to Connect an agent and to webhooks and API keys", async () => {
    installNetwork(readyRoutes());
    renderAppAt("/settings");
    const agents = await screen.findByRole("region", { name: "Agents and API keys" });
    expect(within(agents).getByText(/Agents never send, launch or approve\./)).toBeTruthy();
    expect(within(agents).getByRole("link", { name: "Open developers" }).getAttribute("href")).toBe(
      "/settings/developers",
    );
    await userEvent.click(within(agents).getByRole("link", { name: "Connect an agent" }));
    await screen.findByRole("heading", { level: 1, name: "Connect an agent" });
    expect(currentPath()).toBe("/settings/connect-agent");
  });

  it("AC-F015-4 T-095 account, workspace, members and billing open BuildBase's own screens through the SDK", async () => {
    installNetwork(readyRoutes());
    renderAppAt("/settings");
    const workspace = await screen.findByRole("region", { name: "This workspace" });
    for (const [name, section] of [
      ["Open Members and roles", "users"],
      ["Open Plan and billing", "subscription"],
      ["Open Workspace", "general"],
    ] as const) {
      await userEvent.click(within(workspace).getByRole("button", { name }));
      expect(sdkActions.openWorkspaceSettings).toHaveBeenLastCalledWith(section);
    }
    const account = screen.getByRole("region", { name: "Your account" });
    await userEvent.click(within(account).getByRole("button", { name: "Open Profile" }));
    expect(sdkActions.openWorkspaceSettings).toHaveBeenLastCalledWith("profile");
  });
});

describe("every settings screen", () => {
  for (const [path, title] of [
    ["/settings/provider-apps", "Provider apps"],
    ["/settings/models", "AI models"],
    ["/settings/discovery", "Discovery"],
    ["/settings/contact-finding", "Contact finding"],
    ["/settings/tracking-domains", "Tracking domains"],
    ["/settings/crm", "CRM"],
    ["/settings/developers", "Developers"],
    ["/settings/deployment", "Deployment"],
    ["/settings/connect-agent", "Connect an agent"],
  ] as const)
    it(`T-095 ${path} has the way back to Settings and the page header`, async () => {
      installNetwork(deploymentRoutes());
      renderAppAt(path);
      const heading = await screen.findByRole("heading", { level: 1, name: title });
      const head = pageHead();
      expect(head.querySelector(".ce-app-page-head__why")?.textContent).not.toBe("");
      const back = within(head).getByRole("link", { name: "Back to settings" });
      expect(back.getAttribute("href")).toBe("/settings");
      // The way back is part of the page header, before the title (CR-123).
      expect(back.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(head.closest(".ce-settings")).not.toBeNull();
    });

  it("T-095 Developers leads to Connect an agent from its header; the agent card moved there", async () => {
    installNetwork({
      ...readyRoutes(),
      [`GET ${API}/v1/webhook-endpoints`]: () => json(200, { items: [], events: [] }),
      [`GET ${API}/v1/api-keys`]: () => json(200, { items: [], roles: [] }),
    });
    renderAppAt("/settings/developers");
    await screen.findByRole("heading", { level: 1, name: "Developers" });
    const link = within(pageHead()).getByRole("link", { name: "Connect an agent" });
    expect(screen.queryByRole("region", { name: "Your MCP address" })).toBeNull();
    await userEvent.click(link);
    await screen.findByRole("heading", { level: 1, name: "Connect an agent" });
  });
});

describe("Settings: deployment in the new layout", () => {
  it("T-095 Test all and its count sit in the page header; each section's Test sits in its head beside the title", async () => {
    installNetwork(deploymentRoutes());
    await openScreen();
    const head = pageHead();
    await userEvent.click(within(head).getByRole("button", { name: "Test all" }));
    await within(head).findByText("Passed: 6. Failed: 1. Not set up: 2.");
    for (const name of ["Vault key", "Web app sign-in (BuildBase)", "Billing"]) {
      const region = section(name);
      const sectionHead = region.querySelector(".ce-deployment__head");
      if (sectionHead === null) throw new Error(`${name} has no head`);
      expect(within(sectionHead as HTMLElement).getByRole("heading", { name })).toBeTruthy();
      expect(
        within(sectionHead as HTMLElement).getByRole("button", { name: `Test ${name}` }),
      ).toBeTruthy();
      expect(within(sectionHead as HTMLElement).getByRole("status")).toBeTruthy();
    }
    // Secrets stay masked; the BuildBase form lays its fields out in columns.
    const buildbase = section("Web app sign-in (BuildBase)");
    expect(within(buildbase).getByLabelText("Auth client secret")).toHaveProperty("value", "");
    expect(within(buildbase).getByRole("form").className).toContain("ce-settings__fields");
    expect(await violations()).toEqual([]);
  });

  it("CR-117 T-095 a change that needs a recent sign-in says why, and the page comes back to that section", async () => {
    installNetwork(
      deploymentRoutes({
        [SAVE_AGENT_CLIENT]: () => apiError(403, "auth.recent_sign_in_required"),
      }),
    );
    await openScreen();
    const mcp = section("AI agents (MCP): BuildBase agent client");
    await userEvent.type(within(mcp).getByLabelText("Agent client ID"), "agent_1");
    await userEvent.type(within(mcp).getByLabelText("Agent client secret"), "fake-agent-secret");
    await userEvent.click(within(mcp).getByRole("button", { name: "Save agent client" }));
    await screen.findByText(
      "This change needs a recent sign-in. BuildBase asks you to sign in again, then you come back to this section.",
    );
    await vi.waitFor(() => {
      expect(sdkActions.signIn).toHaveBeenCalledTimes(1);
    });

    // Back from BuildBase: the same section says so, once.
    cleanup();
    await openScreen();
    const again = section("AI agents (MCP): BuildBase agent client");
    expect(within(again).getByText("You signed in again.")).toBeTruthy();
    expect(within(section("Vault key")).queryByText("You signed in again.")).toBeNull();
    cleanup();
    await openScreen();
    expect(screen.queryByText("You signed in again.")).toBeNull();
  });
});
