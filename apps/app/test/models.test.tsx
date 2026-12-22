// T-032: Settings: models (F-026 screens) in jsdom: the model each task uses
// and choosing one (AC-F026-1), this month's spend against the cap
// (AC-F026-3), the rules for members (AC-F026-4), provider keys, the
// instance's AI Gateway, default models and keys for instance admins
// (CR-145), and loading and error states
// (CL-UI-04). Fake keys only.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  API,
  apiError,
  installNetwork,
  json,
  readyRoutes,
  SESSION,
  type Routes,
} from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeAll(() => {
  // jsdom has no pointer capture; Radix Select asks for it.
  Object.defineProperty(Element.prototype, "hasPointerCapture", { value: () => false });
  Object.defineProperty(Element.prototype, "releasePointerCapture", { value: () => undefined });
});

beforeEach(() => {
  resetSdk();
});

const OVERVIEW = `GET ${API}/v1/models`;
const RULES = `GET ${API}/v1/settings/models`;
const SAVE_RULES = `PUT ${API}/v1/settings/models`;
const SAVE_PROFILE = `PUT ${API}/v1/models/profiles`;
const SAVE_KEY = `PUT ${API}/v1/models/keys/anthropic`;
const GATEWAY = `GET ${API}/v1/settings/model_gateway/instance`;
const SMALL = "@cf/meta/llama-3.1-8b-instruct-fast";
const LARGE = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

const catalog = (id: string, label: string, capabilities: string[]) => ({
  id,
  label,
  capabilities,
  pricing: null,
});

const profile = (overrides: Record<string, unknown> = {}) => ({
  level: "instance",
  scopeId: null,
  task: null,
  provider: "workers-ai",
  model: SMALL,
  capabilities: ["chat", "structured"],
  keySource: "platform",
  temperature: null,
  maxTokens: null,
  pricing: null,
  ...overrides,
});

function overview(overrides: Record<string, unknown> = {}) {
  const uses = { ...profile(), source: "default" };
  return {
    providers: [
      {
        id: "workers-ai",
        name: "Workers AI",
        capabilities: ["chat", "structured", "embed"],
        key: "optional",
        models: [
          catalog(SMALL, "Workers AI, small", ["chat", "structured"]),
          catalog(LARGE, "Workers AI, large", ["chat", "structured"]),
        ],
        keys: { workspace: null, instance: null },
      },
      {
        id: "anthropic",
        name: "Anthropic",
        capabilities: ["chat", "structured", "tools"],
        key: "required",
        models: [catalog("claude-haiku-4-5", "Claude, Haiku", ["chat", "structured", "tools"])],
        keys: { workspace: null, instance: null },
      },
    ],
    transport: { gateway: false, binding: true },
    profiles: [],
    tasks: [
      { task: "triage", needs: ["structured"], uses, calls: 412, costMicros: 29000 },
      { task: "chat", needs: ["chat", "tools"], uses: null, calls: 0, costMicros: 0 },
    ],
    usage: {
      period: "2026-11",
      spentMicros: 3_050_000,
      capMicros: 5_000_000,
      ratio: 0.61,
      alert: false,
      reached: false,
    },
    ...overrides,
  };
}

function setting(section: string, value: Record<string, unknown>, version = 0) {
  return {
    setting: {
      section,
      scope: section === "models" ? "workspace" : "instance",
      layer: section === "models" ? "workspace" : "instance",
      value,
      source: "default",
      version,
      updatedAt: null,
      updatedBy: null,
      limits: [],
    },
  };
}

const RULES_VALUE = { allowedProviders: null, membersMayChoose: true, monthlySpendCapUsd: 5 };

function routes(extra: Routes = {}): Routes {
  return {
    ...readyRoutes(),
    [OVERVIEW]: () => json(200, overview()),
    [RULES]: () => json(200, setting("models", RULES_VALUE)),
    ...extra,
  };
}

async function violations(): Promise<string[]> {
  const result = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

describe("Settings: models", () => {
  it("AC-F026-1 AC-F026-3 shows each task's model, its calls this month and spend against the cap", async () => {
    installNetwork(routes());
    renderAppAt("/settings/models");
    await screen.findByRole("heading", { level: 1, name: "AI models" });
    const table = await screen.findByRole("table", { name: /The model each task uses/ });
    const triage = within(table).getByRole("row", { name: /Triage/ });
    expect(within(triage).getByText("Workers AI, small (instance default)")).toBeTruthy();
    expect(within(triage).getByText("412 calls")).toBeTruthy();
    const chat = within(table).getByRole("row", { name: /Persona and copilot chat/ });
    expect(within(chat).getByText("No model can do this yet")).toBeTruthy();
    expect(screen.getByText("Spend this month: 61% of the $5.00 workspace cap.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "AI Gateway" })).toBeNull();
    expect(await violations()).toEqual([]);
  });

  it("AC-F026-1 choosing a model for a task saves the workspace's profile for it", async () => {
    const network = installNetwork(
      routes({ [SAVE_PROFILE]: () => json(200, { profile: profile({ level: "workspace" }) }) }),
    );
    renderAppAt("/settings/models");
    const trigger = await screen.findByRole("combobox", { name: "Model for Triage" });
    trigger.focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.click(await screen.findByRole("option", { name: "Workers AI, large" }));
    await waitFor(() => {
      expect(network.sent(SAVE_PROFILE)[0]?.body).toEqual({
        level: "workspace",
        scopeId: null,
        task: "triage",
        provider: "workers-ai",
        model: LARGE,
        capabilities: ["chat", "structured"],
        keySource: "platform",
      });
    });
  });

  it("AC-F026-4 limits the providers members may use and sets the cap", async () => {
    const network = installNetwork(
      routes({ [SAVE_RULES]: () => json(200, setting("models", RULES_VALUE, 1)) }),
    );
    renderAppAt("/settings/models");
    const form = await screen.findByRole("form", { name: "Members and spend" });
    await userEvent.click(within(form).getByRole("checkbox", { name: "Anthropic" }));
    const cap = within(form).getByLabelText("Monthly spend cap in US dollars");
    await userEvent.clear(cap);
    await userEvent.type(cap, "25");
    await userEvent.click(within(form).getByRole("button", { name: "Save rules" }));
    await waitFor(() => {
      expect(network.sent(SAVE_RULES)[0]?.body).toEqual({
        value: { allowedProviders: ["workers-ai"], membersMayChoose: true, monthlySpendCapUsd: 25 },
        version: 0,
      });
    });
  });

  it("saves a provider key, shown only masked afterwards", async () => {
    const network = installNetwork(
      routes({ [SAVE_KEY]: () => json(200, { provider: "anthropic", masked: "••••41d7" }) }),
    );
    renderAppAt("/settings/models");
    await userEvent.click(await screen.findByRole("button", { name: "Add a key for Anthropic" }));
    const sheet = await screen.findByRole("dialog", { name: "Add a key for Anthropic" });
    await userEvent.type(within(sheet).getByLabelText("API key"), "fake-anthropic-key-41d7");
    await userEvent.click(within(sheet).getByRole("button", { name: "Save key" }));
    await waitFor(() => {
      expect(network.sent(SAVE_KEY)[0]?.body).toEqual({ key: "fake-anthropic-key-41d7" });
    });
    const providers = overview().providers.map((provider) =>
      provider.id === "anthropic"
        ? { ...provider, keys: { workspace: "••••41d7", instance: null } }
        : provider,
    );
    network.routes[OVERVIEW] = () => json(200, overview({ providers }));
    renderAppAt("/settings/models");
    expect(await screen.findByText("Workspace key ••••41d7")).toBeTruthy();
  });

  it("shows instance admins the AI Gateway, and says when no model can be reached", async () => {
    installNetwork(
      routes({
        [`GET ${API}/v1/auth/session`]: () =>
          json(200, { session: { ...SESSION, instanceAdmin: true } }),
        [OVERVIEW]: () => json(200, overview({ transport: { gateway: false, binding: false } })),
        [GATEWAY]: () => json(200, setting("model_gateway", { accountId: null, gatewayId: null })),
      }),
    );
    renderAppAt("/settings/models");
    expect(await screen.findByText("Models cannot be reached yet.")).toBeTruthy();
    const gateway = await screen.findByRole("form", { name: "AI Gateway" });
    expect(within(gateway).getByLabelText("Gateway id")).toBeTruthy();
  });

  it("CR-145 instance admins choose the instance's model for a task and save an instance key", async () => {
    const SAVE_INSTANCE = `PUT ${API}/v1/models/instance/profiles`;
    const SAVE_INSTANCE_KEY = `PUT ${API}/v1/models/instance/keys/anthropic`;
    const network = installNetwork(
      routes({
        [`GET ${API}/v1/auth/session`]: () =>
          json(200, { session: { ...SESSION, instanceAdmin: true } }),
        [GATEWAY]: () => json(200, setting("model_gateway", { accountId: null, gatewayId: null })),
        [SAVE_INSTANCE]: () => json(200, { profile: profile({ task: "triage", model: LARGE }) }),
        [SAVE_INSTANCE_KEY]: () => json(200, { provider: "anthropic", masked: "••••9c2e" }),
      }),
    );
    renderAppAt("/settings/models");
    const section = await screen.findByRole("region", { name: "Instance defaults" });
    const trigger = within(section).getByRole("combobox", { name: "Instance model for Triage" });
    trigger.focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.click(await screen.findByRole("option", { name: "Workers AI, large" }));
    await waitFor(() => {
      expect(network.sent(SAVE_INSTANCE)[0]?.body).toEqual({
        task: "triage",
        provider: "workers-ai",
        model: LARGE,
        capabilities: ["chat", "structured"],
        keySource: "platform",
      });
    });

    const keys = screen.getByRole("region", { name: "Instance provider keys" });
    await userEvent.click(
      within(keys).getByRole("button", { name: "Add an instance key for Anthropic" }),
    );
    const sheet = await screen.findByRole("dialog", { name: "Add an instance key for Anthropic" });
    await userEvent.type(within(sheet).getByLabelText("API key"), "fake-instance-key-9c2e");
    expect(await violations()).toEqual([]);
    await userEvent.click(within(sheet).getByRole("button", { name: "Save key" }));
    await waitFor(() => {
      expect(network.sent(SAVE_INSTANCE_KEY)[0]?.body).toEqual({ key: "fake-instance-key-9c2e" });
    });
  });

  it("CR-145 members who are not instance admins do not see the instance's models or keys", async () => {
    installNetwork(routes());
    renderAppAt("/settings/models");
    await screen.findByRole("combobox", { name: "Model for Triage" });
    expect(screen.queryByRole("region", { name: "Instance defaults" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Instance provider keys" })).toBeNull();
  });

  it("CL-UI-04 shows a problem when the models cannot load", async () => {
    installNetwork(routes({ [OVERVIEW]: () => apiError(403, "auth.forbidden") }));
    renderAppAt("/settings/models");
    expect(await screen.findByText("Only workspace admins can change AI models.")).toBeTruthy();
  });
});
