// T-087: Settings: deployment (CR-107) in jsdom: an instance admin sees every
// setup section, the secrets only masked, and tests each section on its own
// or all at once, each test saying pass, fail or not set up with the reason.
// Fake values only.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API, apiError, BUILDBASE, installNetwork, json } from "./fixtures/fake-api.ts";
import {
  check,
  DEPLOYMENT,
  openScreen,
  overview,
  routes,
  section,
  violations,
} from "./fixtures/deployment.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

describe("Settings: deployment", () => {
  it("T-087 the settings page leads instance admins to the deployment screen", async () => {
    installNetwork(routes());
    renderAppAt("/settings");
    await userEvent.click(await screen.findByRole("link", { name: "Open deployment" }));
    await screen.findByRole("heading", { level: 1, name: "Deployment" });
    expect(currentPath()).toBe("/settings/deployment");
  });

  it("T-087 shows every setup section with the secrets only masked", async () => {
    installNetwork(routes());
    await openScreen();
    for (const name of [
      "Vault key",
      "Web app sign-in (BuildBase)",
      "App addresses",
      "Webhook signing secret",
      "Workspace provisioning",
      "AI Gateway",
      "Tracking domains",
      "Billing",
      "AI agents (MCP): BuildBase agent client",
    ])
      expect(section(name)).toBeTruthy();
    const buildbase = section("Web app sign-in (BuildBase)");
    expect(within(buildbase).getByRole("textbox", { name: "Organisation id" })).toHaveProperty(
      "value",
      BUILDBASE.orgId,
    );
    expect(within(buildbase).getByLabelText("Auth client secret")).toHaveProperty("value", "");
    expect(
      within(buildbase).getByText("Leave it empty to keep the saved one (••••3a9c)."),
    ).toBeTruthy();
    expect(
      within(section("Webhook signing secret")).getByText("Saved secret: ••••beef."),
    ).toBeTruthy();
    expect(await violations()).toEqual([]);
  });

  it("T-087 each section's Test button runs its own check and says how it went", async () => {
    const network = installNetwork(routes());
    await openScreen();
    await userEvent.click(screen.getByRole("button", { name: "Test Vault key" }));
    await within(section("Vault key")).findByText("MASTER_KEY opens the vault.", {
      selector: "[role=status] *",
    });
    await userEvent.click(screen.getByRole("button", { name: "Test Web app sign-in (BuildBase)" }));
    await within(section("Web app sign-in (BuildBase)")).findByText(
      `BuildBase accepts the saved details at ${BUILDBASE.serverUrl}.`,
    );
    await userEvent.click(screen.getByRole("button", { name: "Test Organisation API token" }));
    const provisioning = section("Workspace provisioning");
    await within(provisioning).findByText(
      "BuildBase refused the org API token for a background call.",
    );
    expect(within(provisioning).getByText("Failed")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Test AI Gateway" }));
    await within(section("AI Gateway")).findByText("No AI Gateway is named.");
    expect(within(section("AI Gateway")).getByText("Not set up")).toBeTruthy();
    expect(network.sent(check("vault"))).toHaveLength(1);
    expect(network.sent(check("tracking"))).toHaveLength(0);
    expect(await violations()).toEqual([]);
  });

  it("T-087 Test all runs every check and counts what passed, failed and is not set up", async () => {
    const network = installNetwork(routes());
    await openScreen();
    await userEvent.click(screen.getByRole("button", { name: "Test all" }));
    await screen.findByText("Passed: 6. Failed: 1. Not set up: 2.");
    for (const name of [
      "vault",
      "buildbase",
      "app_origins",
      "webhook_secret",
      "api_token",
      "model_gateway",
      "tracking",
      "billing",
      "mcp",
    ])
      expect(network.sent(check(name))).toHaveLength(1);
    await within(section("App addresses")).findByText(
      "The API answers this app address (http://localhost:3000).",
    );
    // T-088: the MCP endpoint's check, with where agents connect.
    const agents = section("AI agents (MCP): BuildBase agent client");
    await within(agents).findByText(
      "The endpoint answers, agents sign in through https://buildbase.example.com/org, and agent client agent_1 is saved.",
    );
    expect(within(agents).getByText(`Agents connect at ${API}/mcp.`)).toBeTruthy();
  });

  it("T-087 a test that cannot run says why, with the reference", async () => {
    installNetwork(routes({ [check("vault")]: () => apiError(403, "auth.forbidden") }));
    await openScreen();
    await userEvent.click(screen.getByRole("button", { name: "Test Vault key" }));
    await within(section("Vault key")).findByText("Reference cor_test");
  });

  it("T-087 the tracking and AI Gateway sections show what is saved and lead to their own screens", async () => {
    installNetwork(
      routes({
        [DEPLOYMENT]: () =>
          json(
            200,
            overview({
              modelGateway: { accountId: "0123456789abcdef0123456789abcdef", gatewayId: "cm" },
              tracking: {
                configured: true,
                zoneName: "deploy.example",
                cnameTarget: "track.deploy.example",
                masked: "••••9c1d",
              },
            }),
          ),
      }),
    );
    await openScreen();
    expect(
      within(section("Tracking domains")).getByText(
        "Zone deploy.example, CNAME target track.deploy.example, token ••••9c1d.",
      ),
    ).toBeTruthy();
    expect(
      within(section("AI Gateway")).getByText(
        "Account 0123456789abcdef0123456789abcdef, gateway cm.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open tracking domains" }).getAttribute("href")).toBe(
      "/settings/tracking-domains",
    );
    expect(screen.getByRole("link", { name: "Open models" }).getAttribute("href")).toBe(
      "/settings/models",
    );
  });

  it("CL-SEC-01 T-087 a person who is not an instance admin is told so, and nothing is read", async () => {
    const network = installNetwork(routes({}, false));
    renderAppAt("/settings/deployment");
    await screen.findByText("Only an instance admin can open this.");
    expect(network.sent(DEPLOYMENT)).toEqual([]);
  });

  it("CL-UI-04 shows a problem when the sections cannot load", async () => {
    installNetwork(routes({ [DEPLOYMENT]: () => apiError(500, "internal.unexpected") }));
    renderAppAt("/settings/deployment");
    await screen.findByText("The deployment settings could not load.");
  });
});
