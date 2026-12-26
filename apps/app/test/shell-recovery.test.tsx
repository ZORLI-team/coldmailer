// CR-225: what the shell does when something it needs did not arrive: the
// list of workspaces, a file of an older build, the API's answer to a
// sign-out; and a workspace switch over changes not saved.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { signOutFailure } from "../src/lib/sign-out-failure.ts";
import { mayLeave } from "../src/lib/leaving.ts";
import { reloadOnce } from "../src/lib/reload-once.ts";
import { API, apiError, installNetwork, json, readyRoutes } from "./fixtures/fake-api.ts";
import { pauseRoutes, PAUSE_SETTING } from "./fixtures/pause.ts";
import { PERSONA_ID, personaRoutes } from "./fixtures/personas.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { providerProps, resetSdk, sdkActions, setSdk, WORKSPACES } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
  window.sessionStorage.clear();
  signOutFailure.set(false);
});

describe("the list of workspaces", () => {
  it("CR-225 one that could not be read is not taken for none, and is read again on request", async () => {
    installNetwork(readyRoutes());
    setSdk({ workspaces: [], error: "no answer" });
    renderAppAt("/");
    const notice = await screen.findByRole("alert");
    expect(notice.textContent).toContain("Your workspaces could not be loaded.");
    expect(screen.queryByText(/No workspace yet/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Create a workspace" })).toBeNull();
    sdkActions.fetchWorkspaces.mockClear();
    await userEvent.click(within(notice).getByRole("button", { name: "Try again" }));
    expect(sdkActions.fetchWorkspaces).toHaveBeenCalledOnce();
  });

  it("CR-225 with none yet, a page that needs one leads to Home", async () => {
    installNetwork(readyRoutes());
    setSdk({ workspaces: [] });
    renderAppAt("/campaigns");
    await screen.findByText("You have no workspace yet.");
    const main = within(screen.getByRole("main"));
    expect(main.getByRole("link", { name: "Go to Home" }).getAttribute("href")).toBe("/");
  });
});

describe("a workspace switch over changes not saved", () => {
  it("CR-225 asks first, and Cancel stops the switch", async () => {
    installNetwork(personaRoutes());
    renderAppAt(`/personas/${PERSONA_ID}?tab=fits`);
    const form = within(await screen.findByRole("form", { name: "Persona" }));
    expect(await mayLeave()).toBe(true);
    await userEvent.type(form.getByRole("textbox", { name: "Name" }), " two");
    const { callbacks } = providerProps[0]?.["auth"] as {
      callbacks: { onWorkspaceChange: (to: unknown) => Promise<void> };
    };
    const ask = () => callbacks.onWorkspaceChange({ workspace: WORKSPACES[1] });
    const cancelled = expect(ask()).rejects.toThrow("cancelled");
    let dialog = await screen.findByRole("dialog", { name: "Leave without saving?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await cancelled;
    const left = ask();
    dialog = await screen.findByRole("dialog", { name: "Leave without saving?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Leave without saving" }));
    await left;
  });
});

describe("signing out", () => {
  it("CR-225 a sign-out the API did not confirm is told on the sign-in page, and done again", async () => {
    const network = installNetwork({
      ...readyRoutes(),
      [`POST ${API}/v1/auth/signout`]: () => apiError(503, "dependency.unavailable"),
    });
    renderAppAt("/settings");
    await screen.findByRole("heading", { level: 1, name: "Settings" });
    const { callbacks } = providerProps[0]?.["auth"] as {
      callbacks: { onSignOut: () => Promise<void> };
    };
    await callbacks.onSignOut().catch(() => undefined);
    setSdk({ isAuthenticated: false });
    await userEvent.click(screen.getByRole("link", { name: /^Inbox/ }));
    const notice = await screen.findByRole("alert");
    expect(notice.textContent).toContain("You may still be signed in on this browser.");
    network.routes[`POST ${API}/v1/auth/signout`] = () => new Response(null, { status: 204 });
    await userEvent.click(within(notice).getByRole("button", { name: "Sign out again" }));
    await waitFor(() => {
      expect(screen.queryByRole("alert")).toBeNull();
    });
  });
});

describe("a file of an older build", () => {
  it("CR-225 reloads the page once per build, never in a loop", () => {
    const reload = vi.fn();
    expect(reloadOnce("/assets/index-a.js", reload)).toBe(true);
    expect(reloadOnce("/assets/index-a.js", reload)).toBe(false);
    expect(reloadOnce("/assets/index-b.js", reload)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });
});

describe("Pause all sending", () => {
  const access = (permissions: string[]) => ({
    [`GET ${API}/v1/auth/access`]: () =>
      json(200, { access: { isOwner: false, permissions, role: "member" } }),
  });

  it("CR-225 is not offered to someone who may not use it", async () => {
    const network = installNetwork({ ...pauseRoutes(), ...access(["resources.read"]) });
    renderAppAt("/settings");
    await screen.findByRole("heading", { level: 1, name: "Settings" });
    await waitFor(() => {
      expect(network.sent(`GET ${API}/v1/auth/access`).length).toBeGreaterThan(0);
      expect(screen.queryByRole("button", { name: "Pause all sending" })).toBeNull();
    });
  });

  it("CR-225 whose state could not be read is read again at a press", async () => {
    const routes = pauseRoutes();
    const network = installNetwork({ ...routes, [PAUSE_SETTING]: () => apiError(500, "x.y") });
    renderAppAt("/settings");
    await screen.findByRole("heading", { level: 1, name: "Settings" });
    const button = await screen.findByRole<HTMLButtonElement>("button", {
      name: "Pause all sending",
    });
    await waitFor(() => {
      expect(button.disabled).toBe(false);
    });
    network.routes[PAUSE_SETTING] = routes[PAUSE_SETTING];
    await userEvent.click(button);
    await waitFor(async () => {
      await userEvent.click(screen.getByRole("button", { name: "Pause all sending" }));
      expect(screen.queryByRole("dialog", { name: "Pause all sending?" })).not.toBeNull();
    });
  });
});
