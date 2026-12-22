// T-091 (CR-114): the setup wizard's optional AI agents step and its
// finished page (the health check, next steps and the MASTER_KEY warning)
// against a scripted API, and the wizard's pages under axe.
import { BRAND } from "@ce/brand";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  check,
  DEPLOYMENT,
  FAKE_SECRET,
  overview,
  result,
  SAVE_AGENT_CLIENT,
  violations,
} from "./fixtures/deployment.ts";
import { API, installNetwork, json, setupRoutes } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import { adminRoutes, AGENTS_SKIPPED, startSetup } from "./fixtures/setup-page.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

describe("the setup wizard's last steps", () => {
  it("T-091 the AI agents step saves the agent client as the deployment screen does, its secret never shown back", async () => {
    const network = installNetwork(
      adminRoutes(
        {},
        {
          [SAVE_AGENT_CLIENT]: () =>
            json(200, overview({ agentClient: { clientId: "agent_1", clientSecret: "••••7f3a" } })),
        },
      ),
    );
    renderAppAt("/setup");
    await screen.findByRole("heading", { level: 1, name: "Optional: let AI agents connect" });
    expect(screen.getByText(`${API}/mcp`)).toBeTruthy();
    await userEvent.type(screen.getByRole("textbox", { name: "Agent client ID" }), "agent_1");
    await userEvent.type(screen.getByLabelText("Agent client secret"), FAKE_SECRET);
    network.routes[DEPLOYMENT] = () =>
      json(200, overview({ agentClient: { clientId: "agent_1", clientSecret: "••••7f3a" } }));
    await userEvent.click(screen.getByRole("button", { name: "Save agent client" }));
    await screen.findByText("Agent client saved.", { selector: "span" });
    expect(network.sent(SAVE_AGENT_CLIENT)[0]?.body).toEqual({
      clientId: "agent_1",
      clientSecret: FAKE_SECRET,
    });
    expect(document.body.textContent).not.toContain(FAKE_SECRET);
    await userEvent.click(screen.getByRole("button", { name: "Finish setup" }));
    await screen.findByRole("heading", { level: 1, name: "Your instance is ready" });
  });

  it("T-091 the finished page checks everything now and again on Test all again, lists next steps and the MASTER_KEY warning", async () => {
    window.localStorage.setItem(AGENTS_SKIPPED, "1");
    const network = installNetwork(adminRoutes());
    renderAppAt("/setup");
    await screen.findByRole("heading", { level: 1, name: "Your instance is ready" });
    const health = within(screen.getByRole("region", { name: "Health check" }));
    await waitFor(() => {
      expect(health.getAllByRole("listitem").map((row) => row.textContent)).toEqual([
        "Vault keyPassed",
        "BuildBase sign-inPassed",
        "WebhookPassed",
        "Workspaces3 in BuildBase",
        "AI agents (MCP)Not set up",
        "MASTER_KEY stored as a secretCheck in Cloudflare",
      ]);
    });
    for (const name of ["vault", "buildbase", "webhook_secret", "api_token", "mcp"])
      expect(network.sent(check(name))).toHaveLength(1);
    network.routes[check("vault")] = () =>
      result(
        "vault",
        "fail",
        {},
        { code: "vault.master_key_wrong", message: "MASTER_KEY is wrong." },
      );
    await userEvent.click(health.getByRole("button", { name: "Test all again" }));
    await health.findByText("Vault key: MASTER_KEY is wrong.");
    expect(network.sent(check("vault"))).toHaveLength(2);

    const next = within(screen.getByRole("region", { name: "What to do next" }));
    // Home's section since T-092: /home opens Home's getting-started steps at /.
    expect(next.getByRole("link", { name: /Set up your workspace/ }).getAttribute("href")).toBe(
      "/home",
    );
    expect(next.getByRole("link", { name: /Deployment settings/ }).getAttribute("href")).toBe(
      "/settings/deployment",
    );
    expect(screen.getByText(/MASTER_KEY is a secret or a plain-text variable/)).toBeTruthy();
    await userEvent.click(next.getByRole("button", { name: /Connect AI agents/ }));
    await screen.findByRole("heading", { level: 1, name: "Optional: let AI agents connect" });
  });

  it("CL-UI-05 T-091 the welcome, a step and the finished page have no axe violations", async () => {
    installNetwork(setupRoutes());
    const { unmount } = renderAppAt("/setup");
    await screen.findByRole("heading", { level: 1, name: `Let's set up ${BRAND.name}` });
    expect(await violations()).toEqual([]);
    await startSetup();
    await screen.findByLabelText("Setup code");
    expect(await violations()).toEqual([]);
    unmount();

    window.localStorage.setItem(AGENTS_SKIPPED, "1");
    installNetwork(adminRoutes());
    renderAppAt("/setup");
    await screen.findByRole("heading", { level: 1, name: "Your instance is ready" });
    await screen.findByText("Workspaces");
    expect(await violations()).toEqual([]);
  });
});
