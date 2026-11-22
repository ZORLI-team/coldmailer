/** Setup page helpers shared by its tests: scripted answers and the wizard's steps. */
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { check, DEPLOYMENT, overview, result } from "./deployment.ts";
import { API, BUILDBASE, json, readyRoutes, type Routes } from "./fake-api.ts";

export function status(change: Record<string, unknown> = {}) {
  return {
    status: "required",
    buildbase: null,
    adminClaimed: false,
    tokenAccepted: true,
    vault: { status: "ok", dataKeys: "none" },
    access: "setup_code",
    webhookSecret: false,
    appOrigins: { source: "derived", origins: [], site: "localhost" },
    ...change,
  };
}

export function publicStatus(change: Record<string, unknown> = {}) {
  return () =>
    json(200, {
      status: "required",
      adminClaimed: false,
      access: "setup_code",
      vaultReady: true,
      ...change,
    });
}

/** The wizard's steps, each as its text and whether it is done or the current one. */
export function checklist(): string[] {
  const list = screen.getByRole("navigation", { name: "Setup steps" });
  return within(list)
    .getAllByRole("listitem")
    .map((item) => {
      const step = item.firstElementChild;
      const state =
        step?.getAttribute("aria-current") === "step"
          ? "current"
          : (step?.getAttribute("data-state") ?? "");
      return `${item.textContent}: ${state}`;
    });
}

/** Welcome's Start setup, when the wizard opens on it. */
export async function startSetup() {
  await userEvent.click(await screen.findByRole("button", { name: "Start setup" }));
}

export async function enterToken(token: string) {
  await userEvent.type(await screen.findByLabelText(/^Setup (code|token)$/), token);
  await userEvent.click(screen.getByRole("button", { name: "Check code" }));
}

/** The footer's Continue, once the step is done. */
export async function continueSetup() {
  await userEvent.click(screen.getByRole("button", { name: "Continue" }));
}

/** This browser passed the optional AI agents step (the wizard's own key). */
export const AGENTS_SKIPPED = "ce-setup-agents-skipped";

/** A finished instance as its admin sees it; `change` alters the setup status and deployment. */
export function adminRoutes(
  change: { setup?: Record<string, unknown>; deployment?: Record<string, unknown> } = {},
  extra: Routes = {},
): Routes {
  return {
    ...readyRoutes(),
    [`GET ${API}/v1/setup/status`]: publicStatus({
      status: "complete",
      adminClaimed: true,
      access: "admin",
    }),
    [`POST ${API}/v1/setup/verify`]: () =>
      json(200, {
        setup: status({
          status: "complete",
          buildbase: BUILDBASE,
          adminClaimed: true,
          tokenAccepted: false,
          webhookSecret: true,
          ...change.setup,
        }),
        via: "admin",
      }),
    [DEPLOYMENT]: () => json(200, overview(change.deployment)),
    [check("vault")]: () => result("vault", "pass", { dataKeys: "verified" }),
    [check("buildbase")]: () => result("buildbase", "pass", { serverUrl: BUILDBASE.serverUrl }),
    [check("webhook_secret")]: () => result("webhook_secret", "pass", { masked: "••••beef" }),
    [check("api_token")]: () => result("api_token", "pass", { workspaces: 3 }),
    [check("mcp")]: () =>
      result(
        "mcp",
        "off",
        {},
        { code: "mcp.agent_client_not_configured", message: "No agent client is saved." },
      ),
    ...extra,
  };
}
