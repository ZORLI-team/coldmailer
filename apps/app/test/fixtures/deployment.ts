/**
 * The deployment screen's jsdom fixtures (T-087): its routes on the fake
 * API, a working instance's sections and test results, and helpers to open
 * the screen and find a section. Fake values only.
 */
import { screen } from "@testing-library/react";
import axe from "axe-core";
import { API, BUILDBASE, json, readyRoutes, SESSION, type Routes } from "./fake-api.ts";
import { renderAppAt } from "./render-app.tsx";

export const DEPLOYMENT = `GET ${API}/v1/deployment`;
export const SAVE_BUILDBASE = `PUT ${API}/v1/deployment/buildbase`;
export const SAVE_BILLING = `PUT ${API}/v1/settings/billing/instance`;
export const SAVE_AGENT_CLIENT = `PUT ${API}/v1/deployment/agent-client`;
export const REMOVE_AGENT_CLIENT = `DELETE ${API}/v1/deployment/agent-client`;
export const BACKFILL = `POST ${API}/v1/provisioning/backfill`;
export const check = (name: string) => `POST ${API}/v1/deployment/checks/${name}`;
export const FAKE_SECRET = "fake-client-secret-never-shown-7f3a";

export function overview(overrides: Record<string, unknown> = {}) {
  return {
    vault: { status: "ok", dataKeys: "verified" },
    buildbase: { ...BUILDBASE, clientSecret: "••••3a9c", apiToken: "••••d41e" },
    appOrigins: { source: "settings", origins: ["https://app.example.com"], site: null },
    webhookSecret: { masked: "••••beef", updatedAt: 1 },
    billing: { mode: "self_host", version: 2 },
    modelGateway: { accountId: null, gatewayId: null },
    agentClient: { clientId: null, clientSecret: null },
    tracking: { configured: false, zoneName: null, cnameTarget: null, masked: null },
    ...overrides,
  };
}

export function result(
  name: string,
  status: "pass" | "fail" | "off",
  details: Record<string, string | number> = {},
  problem: { code: string; message: string } | null = null,
) {
  return json(200, {
    check: name,
    status,
    checkedAt: 1,
    details,
    problem: problem === null ? null : { ...problem, kind: "permanent", details: {} },
  });
}

export const PASSING: Routes = {
  [check("vault")]: () => result("vault", "pass", { dataKeys: "verified" }),
  [check("buildbase")]: () => result("buildbase", "pass", { serverUrl: BUILDBASE.serverUrl }),
  [check("app_origins")]: () =>
    result("app_origins", "pass", { origin: "http://localhost:3000", source: "settings" }),
  [check("webhook_secret")]: () => result("webhook_secret", "pass", { masked: "••••beef" }),
  [check("api_token")]: () =>
    result(
      "api_token",
      "fail",
      {},
      {
        code: "buildbase.api_token_refused",
        message: "BuildBase refused the org API token for a background call.",
      },
    ),
  [check("model_gateway")]: () =>
    result(
      "model_gateway",
      "off",
      {},
      {
        code: "deployment.gateway_not_set",
        message: "No AI Gateway is named.",
      },
    ),
  [check("tracking")]: () =>
    result(
      "tracking",
      "off",
      {},
      {
        code: "tracking_domain.not_configured",
        message: "Tracking domains are not set up.",
      },
    ),
  [check("billing")]: () => result("billing", "pass", { mode: "self_host" }),
  [check("mcp")]: () =>
    result("mcp", "pass", {
      endpoint: `${API}/mcp`,
      authorizationServer: "https://buildbase.example.com/org",
      agentClientId: "agent_1",
    }),
};

export function routes(extra: Routes = {}, admin = true): Routes {
  return {
    ...readyRoutes(),
    [`GET ${API}/v1/auth/session`]: () =>
      json(200, { session: { ...SESSION, instanceAdmin: admin } }),
    [DEPLOYMENT]: () => json(200, overview()),
    ...PASSING,
    ...extra,
  };
}

export async function violations(): Promise<string[]> {
  const found = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return found.violations.map((violation) => violation.id);
}

export async function openScreen(): Promise<void> {
  renderAppAt("/settings/deployment");
  await screen.findByRole("button", { name: "Test all" });
}

export function section(name: string): HTMLElement {
  return screen.getByRole("region", { name });
}
