// T-019: the app shell in jsdom against a scripted API, with BuildBase's
// React SDK stood in (test/fixtures/sdk.ts). The real SDK, API and fakes run
// in Chromium in e2e/.
import { BRAND } from "@ce/brand";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { pendingRedirect } from "../src/lib/pending-redirect.ts";
import {
  API,
  apiError,
  BUILDBASE,
  installNetwork,
  json,
  readyRoutes,
  SESSION,
  setupRoutes,
} from "./fixtures/fake-api.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";
import { providerProps, resetSdk, sdkActions, setSdk, WORKSPACES } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

/** The main navigation's labels in design/screens/Main.dc.html, in order. */
function designNavLabels(): string[] {
  const html = readFileSync(
    join(import.meta.dirname, "../../../design/screens/Main.dc.html"),
    "utf8",
  );
  const nav = /<nav aria-label="Main"[\s\S]*?<div style="margin-top: auto/.exec(html)?.[0] ?? "";
  return [...nav.matchAll(/<span style="flex: 1">([^<]+)<\/span>/g)].map((match) => match[1] ?? "");
}

describe("start-up", () => {
  it("AC-F015-2 reads /config.json at startup, then the API's, with no deployment values in the build", async () => {
    const network = installNetwork(readyRoutes());
    renderAppAt("/inbox");
    await screen.findByRole("heading", { level: 1, name: "Inbox" });
    expect(network.requests[0]?.url).toBe("/config.json");
    expect(network.sent(`GET ${API}/config.json`)).toHaveLength(1);
    expect(providerProps[0]).toMatchObject({
      serverUrl: BUILDBASE.serverUrl,
      orgId: BUILDBASE.orgId,
      auth: { clientId: BUILDBASE.clientId, redirectUrl: "http://localhost:3000/sign-in" },
    });
  });

  it("CL-UI-04 shows a loading state, then explains a deployment without its API address", async () => {
    installNetwork({
      ...readyRoutes(),
      "GET /config.json": () =>
        apiError(503, "config.not_configured", { missing: ["API_BASE_URL"] }),
    });
    renderAppAt("/inbox");
    expect(screen.getByRole("status").textContent).toContain(`Loading ${BRAND.name}`);
    await screen.findByRole("heading", { name: "This deployment is missing its configuration" });
    expect(screen.getByText(/Set API_BASE_URL in the Cloudflare dashboard/)).toBeTruthy();
    expect(screen.getByText("Reference cor_test")).toBeTruthy();
  });

  it("CL-UI-04 says so when the API cannot be reached, and tries again", async () => {
    const network = installNetwork(readyRoutes());
    network.routes[`GET ${API}/config.json`] = () => {
      throw new TypeError("Failed to fetch");
    };
    renderAppAt("/inbox");
    await screen.findByRole("heading", { name: "The app cannot reach its API" });
    network.routes[`GET ${API}/config.json`] = readyRoutes()[
      `GET ${API}/config.json`
    ] as () => Response;
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("heading", { level: 1, name: "Inbox" });
  });

  it("AC-F009-1 before setup, every page sends people to the setup page", async () => {
    installNetwork(setupRoutes());
    renderAppAt("/settings");
    await screen.findByRole("heading", { level: 1, name: `Let's set up ${BRAND.name}` });
    expect(currentPath()).toBe("/setup");
    expect(providerProps).toHaveLength(0);
    expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();
  });

  it("AC-F009-1 an API that still waits for setup sends a signed-in visit to the setup page", async () => {
    installNetwork({
      ...readyRoutes(),
      [`GET ${API}/v1/auth/session`]: () => apiError(503, "setup.required"),
    });
    renderAppAt("/review");
    await screen.findByRole("heading", { level: 1, name: "Check the vault key" });
    expect(currentPath()).toBe("/setup");
  });
});

describe("sign-in", () => {
  it("AC-F015-3 a signed-out visitor goes to sign in, and the page they asked for is kept", async () => {
    installNetwork({
      ...readyRoutes(),
      [`GET ${API}/v1/auth/session`]: () => apiError(401, "auth.signed_out"),
    });
    setSdk({ isAuthenticated: false, user: undefined });
    renderAppAt("/settings?tab=members");
    await screen.findByRole("heading", { name: `Sign in to ${BRAND.name}` });
    expect(currentPath()).toBe(`/sign-in?redirect=${encodeURIComponent("/settings?tab=members")}`);
    await userEvent.click(screen.getByRole("button", { name: "Continue to sign in" }));
    expect(sdkActions.signIn).toHaveBeenCalledOnce();
    expect(pendingRedirect.peek()).toBe("/settings?tab=members");
  });

  it("AC-F015-3 back from BuildBase, the person lands on the page they asked for", async () => {
    installNetwork(readyRoutes());
    pendingRedirect.save("/settings");
    renderAppAt("/sign-in?code=abc");
    await screen.findByRole("heading", { level: 1, name: "Settings" });
    expect(currentPath()).toBe("/settings");
  });

  it("AC-F011-1 the provider swaps BuildBase's code through the API and keeps no session itself", async () => {
    const network = installNetwork({
      ...readyRoutes(),
      [`POST ${API}/v1/auth/verify`]: () => json(200, { session: SESSION }),
      [`POST ${API}/v1/auth/signout`]: () => json(200, { signedOut: true }),
    });
    renderAppAt("/inbox");
    await screen.findByRole("heading", { level: 1, name: "Inbox" });
    const auth = providerProps[0]?.["auth"] as {
      callbacks: {
        handleAuthentication: (code: string) => Promise<{ sessionId: string }>;
        getSession: () => Promise<string | null>;
        onSignOut: () => Promise<void>;
      };
    };
    expect(await auth.callbacks.handleAuthentication("code-1")).toEqual({ sessionId: "session-1" });
    expect(network.sent(`POST ${API}/v1/auth/verify`)[0]?.body).toEqual({ code: "code-1" });
    expect(network.sent(`POST ${API}/v1/auth/verify`)[0]?.headers.get("X-Correlation-Id")).toMatch(
      /^cor_/,
    );
    expect(await auth.callbacks.getSession()).toBe("session-1");
    await auth.callbacks.onSignOut();
    expect(network.sent(`POST ${API}/v1/auth/signout`)).toHaveLength(1);
    expect(await auth.callbacks.getSession()).toBeNull();
  });
});

describe("the shell", () => {
  it("AC-F015-5 CR-123 UI-12 the navigation matches the design, with Home first and Sequences and Offers beside the setup steps they serve", async () => {
    installNetwork(readyRoutes());
    renderAppAt("/review");
    const nav = await screen.findByRole("navigation", { name: "Main" });
    const links = within(nav).getAllByRole("link");
    expect(designNavLabels()).toEqual([
      "Inbox",
      "Review",
      "Companies",
      "Campaigns",
      "Personas",
      "Mailboxes",
      "Results",
    ]);
    // Home comes first since T-092 (CR-114); Sequences and Offers join in CR-123 (UI-12).
    const labels = links.map((link) => link.textContent);
    const all = "Home Inbox Review Companies Campaigns Sequences Personas Offers Mailboxes Results";
    expect(labels).toEqual(all.split(" "));
    expect(labels.filter((label) => designNavLabels().includes(label))).toEqual(designNavLabels());
    // Each opens its own screen; Campaigns lists the campaigns (T-053), each with its sequence.
    expect(links.map((link) => link.getAttribute("href"))).toEqual(
      all.split(" ").map((label) => (label === "Home" ? "/" : `/${label.toLowerCase()}`)),
    );
    expect(within(nav).getByRole("link", { name: "Review" }).getAttribute("aria-current")).toBe(
      "page",
    );
    expect(screen.getByRole("link", { name: "Settings and billing" }).getAttribute("href")).toBe(
      "/settings",
    );
  });

  it("AC-F015-5 every navigation entry opens inside the shell; an unknown path is not found", async () => {
    installNetwork(readyRoutes());
    renderAppAt("/inbox");
    await screen.findByRole("heading", { level: 1, name: "Inbox" });
    await userEvent.click(screen.getByRole("link", { name: "Results" }));
    // Every entry now opens its built screen (Results since T-054), never the placeholder.
    await screen.findByRole("heading", { level: 1, name: "Results" });
    expect(screen.queryByText("Results is not built yet")).toBeNull();
    window.history.pushState(null, "", "/nowhere");
    window.dispatchEvent(new PopStateEvent("popstate"));
    await screen.findByRole("heading", { name: "This page does not exist" });
    // CR-118: the way back says where it goes (Home, not "the inbox").
    expect(screen.getByRole("link", { name: "Go to Home" }).getAttribute("href")).toBe("/home");
  });

  it("switching workspace names the new workspace on the API's requests, and starts at Home (CR-139)", async () => {
    const network = installNetwork(readyRoutes());
    renderAppAt("/settings");
    await screen.findByRole("heading", { level: 1, name: "Settings" });
    await waitFor(() => {
      expect(sdkActions.setCurrentWorkspace).toHaveBeenCalledWith(WORKSPACES[0]);
    });
    await userEvent.click(screen.getByRole("button", { name: /^Founder workspace/ }));
    await userEvent.click(await screen.findByRole("menuitemradio", { name: "Team workspace" }));
    expect(sdkActions.setCurrentWorkspace).toHaveBeenLastCalledWith(WORKSPACES[1]);
    await waitFor(() => {
      const last = network.sent(`GET ${API}/v1/auth/session`).at(-1);
      expect(last?.headers.get("X-Workspace-Id")).toBe(WORKSPACES[1]?._id);
    });
    await waitFor(() => {
      expect(currentPath()).toBe("/");
    });
  });

  it("D-002 creates workspaces only in BuildBase's own dialog, never in one of ours", async () => {
    installNetwork(readyRoutes());
    renderAppAt("/inbox");
    await userEvent.click(await screen.findByRole("button", { name: /Switch workspace/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Create workspace" }));
    expect(sdkActions.openCreateWorkspace).toHaveBeenCalledOnce();
    expect(screen.queryByRole("textbox", { name: "Workspace name" })).toBeNull();
    expect(sdkActions.createWorkspace).not.toHaveBeenCalled();
  });

  it("signs out after confirming, through BuildBase and then the API", async () => {
    installNetwork(readyRoutes());
    renderAppAt("/inbox");
    await userEvent.click(await screen.findByRole("button", { name: /founder@example.com/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Sign out" }));
    const dialog = await screen.findByRole("dialog", { name: `Sign out of ${BRAND.name}?` });
    await userEvent.click(within(dialog).getByRole("button", { name: "Sign out" }));
    expect(sdkActions.signOut).toHaveBeenCalledOnce();
  });

  it("the command palette opens with Ctrl K and goes to a section", async () => {
    installNetwork(readyRoutes());
    renderAppAt("/inbox");
    await screen.findByRole("heading", { level: 1, name: "Inbox" });
    await userEvent.keyboard("{Control>}k{/Control}");
    await userEvent.click(await screen.findByRole("option", { name: "Results" }));
    await screen.findByRole("heading", { level: 1, name: "Results" });
  });

  it("the theme switch sets data-theme on the page", async () => {
    installNetwork(readyRoutes());
    renderAppAt("/settings");
    await screen.findByRole("heading", { level: 1, name: "Settings" });
    await userEvent.click(screen.getByRole("radio", { name: "Dark" }));
    expect(document.documentElement.dataset["theme"]).toBe("dark");
    await userEvent.click(screen.getByRole("radio", { name: "Light" }));
    expect(document.documentElement.dataset["theme"]).toBe("light");
  });
});

describe("settings", () => {
  it("AC-F015-4 account, security, members, plan and notification preferences open BuildBase's pre-built screens", async () => {
    installNetwork(readyRoutes());
    renderAppAt("/settings");
    await screen.findByRole("heading", { level: 1, name: "Settings" });
    const opened: Record<string, string> = {
      "Open Profile": "profile",
      "Open Security and passkeys": "security",
      "Open Members and roles": "users",
      "Open Plan and billing": "subscription",
      "Open Notification preferences": "notifications",
      "Open Signed-in devices": "devices",
      "Open Workspace": "general",
      "Open Usage": "usage",
    };
    for (const [name, section] of Object.entries(opened)) {
      await userEvent.click(screen.getByRole("button", { name }));
      expect(sdkActions.openWorkspaceSettings).toHaveBeenLastCalledWith(section);
    }
  });

  it("AC-F009-4 only an instance admin sees the way back to setup", async () => {
    const network = installNetwork(readyRoutes());
    renderAppAt("/settings");
    await screen.findByRole("heading", { level: 1, name: "Settings" });
    await waitFor(() => {
      expect(network.sent(`GET ${API}/v1/auth/session`).length).toBeGreaterThan(1);
    });
    expect(screen.queryByRole("link", { name: "Open setup" })).toBeNull();

    network.routes[`GET ${API}/v1/auth/session`] = () =>
      json(200, { session: { ...SESSION, instanceAdmin: true } });
    renderAppAt("/settings");
    expect((await screen.findByRole("link", { name: "Open setup" })).getAttribute("href")).toBe(
      "/setup",
    );
  });
});
