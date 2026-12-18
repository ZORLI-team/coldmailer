// T-084: Settings: CRM (CR-091) in jsdom. HubSpot is off until the
// workspace turns it on and saves its own private app token, which is never
// shown back (AC-F048-4); the do-not-contact import says what it added or
// why it could not run. Fake tokens only; nothing outside is called.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  API,
  apiError,
  installNetwork,
  json,
  readyRoutes,
  type Routes,
} from "./fixtures/fake-api.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

const CRMS = `GET ${API}/v1/crm`;
const CRM_SETTING = `GET ${API}/v1/settings/crm`;
const SAVE_CRM = `PUT ${API}/v1/settings/crm`;
const HUBSPOT_KEY = `PUT ${API}/v1/crm/hubspot/key`;
const REMOVE_HUBSPOT_KEY = `DELETE ${API}/v1/crm/hubspot/key`;
const IMPORT = `POST ${API}/v1/crm/hubspot/do-not-contact/import`;
const FAKE_TOKEN = "pat-fake-hubspot-token-c3d4";

const HUBSPOT_DEALS = { pipeline: "default", dealStage: "appointmentscheduled" };

function hubspot(overrides: Record<string, unknown> = {}) {
  return {
    provider: "hubspot",
    name: "HubSpot",
    enabled: false,
    key: null,
    ready: false,
    ...overrides,
  };
}

function setting(enabled: string[], version = 0) {
  return {
    setting: {
      section: "crm",
      scope: "workspace",
      layer: "workspace",
      value: { enabled, hubspot: HUBSPOT_DEALS },
      source: version === 0 ? "default" : "workspace",
      version,
      updatedAt: null,
      updatedBy: null,
      limits: [],
    },
  };
}

const RUNNING = hubspot({ enabled: true, key: "••••c3d4", ready: true });

function routes(extra: Routes = {}): Routes {
  return {
    ...readyRoutes(),
    [CRMS]: () => json(200, { items: [hubspot()] }),
    [CRM_SETTING]: () => json(200, setting([])),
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

async function importOnce(): Promise<HTMLElement> {
  renderAppAt("/settings/crm");
  const section = await screen.findByRole("region", { name: "Do-not-contact list" });
  await userEvent.click(
    within(section).getByRole("button", { name: "Import do-not-contact list" }),
  );
  return section;
}

describe("Settings: CRM", () => {
  it("AC-F048-4 the settings page leads to the CRM screen", async () => {
    installNetwork(routes());
    renderAppAt("/settings");
    const section = await screen.findByRole("region", { name: "CRM" });
    await userEvent.click(within(section).getByRole("link", { name: "Open CRM" }));
    await screen.findByRole("heading", { level: 1, name: "CRM" });
    expect(currentPath()).toBe("/settings/crm");
  });

  it("AC-F048-4 HubSpot is off with no token until the workspace turns it on with its loaded version", async () => {
    const network = installNetwork(
      routes({ [SAVE_CRM]: () => json(200, setting(["hubspot"], 1)) }),
    );
    renderAppAt("/settings/crm");
    const row = await screen.findByRole("listitem", { name: "HubSpot" });
    expect(within(row).getByText("Off", { exact: true })).toBeTruthy();
    expect(within(row).getByText("Off. No key yet.")).toBeTruthy();
    expect(await violations()).toEqual([]);
    await userEvent.click(within(row).getByRole("switch", { name: "Use HubSpot" }));
    await waitFor(() => {
      expect(network.sent(SAVE_CRM)[0]?.body).toEqual({
        value: { enabled: ["hubspot"], hubspot: HUBSPOT_DEALS },
        version: 0,
      });
    });
    await screen.findByText("HubSpot is on for this workspace.");
    expect(network.sent(HUBSPOT_KEY)).toEqual([]);
  });

  it("AC-F048-4 turned on without a token, HubSpot needs a key; turned off, the rest of the section is kept", async () => {
    const network = installNetwork(
      routes({
        [CRMS]: () => json(200, { items: [hubspot({ enabled: true })] }),
        [CRM_SETTING]: () => json(200, setting(["hubspot"], 3)),
        [SAVE_CRM]: () => json(200, setting([], 4)),
      }),
    );
    renderAppAt("/settings/crm");
    const row = await screen.findByRole("listitem", { name: "HubSpot" });
    expect(within(row).getByText("Needs a key")).toBeTruthy();
    await userEvent.click(within(row).getByRole("switch", { name: "Use HubSpot" }));
    await waitFor(() => {
      expect(network.sent(SAVE_CRM)[0]?.body).toEqual({
        value: { enabled: [], hubspot: HUBSPOT_DEALS },
        version: 3,
      });
    });
  });

  it("AC-F048-4 saves the workspace's HubSpot token in a side sheet, shown only masked, and removes it", async () => {
    const network = installNetwork(
      routes({
        [HUBSPOT_KEY]: () => json(200, { items: [RUNNING] }),
        [REMOVE_HUBSPOT_KEY]: () => json(200, { items: [hubspot({ enabled: true })] }),
      }),
    );
    renderAppAt("/settings/crm");
    await userEvent.click(await screen.findByRole("button", { name: "Add a key for HubSpot" }));
    const sheet = await screen.findByRole("dialog", { name: "Add a key for HubSpot" });
    await userEvent.type(within(sheet).getByLabelText("API key"), FAKE_TOKEN);
    network.routes[CRMS] = () => json(200, { items: [RUNNING] });
    network.routes[CRM_SETTING] = () => json(200, setting(["hubspot"], 1));
    await userEvent.click(within(sheet).getByRole("button", { name: "Save key" }));
    await waitFor(() => {
      expect(network.sent(HUBSPOT_KEY)[0]?.body).toEqual({ key: FAKE_TOKEN });
    });
    const row = await screen.findByRole("listitem", { name: "HubSpot" });
    await within(row).findByText("On, with this workspace's key ••••c3d4.");
    expect(within(row).getByText("Running")).toBeTruthy();
    expect(document.body.textContent).not.toContain(FAKE_TOKEN);
    await userEvent.click(within(row).getByRole("button", { name: "Forget the key for HubSpot" }));
    // CR-139: a forgotten key cannot be shown again, so it asks first.
    await userEvent.click(await screen.findByRole("button", { name: "Forget key" }));
    await waitFor(() => {
      expect(network.sent(REMOVE_HUBSPOT_KEY)).toHaveLength(1);
    });
    await screen.findByText("The key for HubSpot is forgotten. HubSpot stops running.");
  });

  it("CL-UI-03 a token that needs a recent sign-in says so", async () => {
    installNetwork(routes({ [HUBSPOT_KEY]: () => apiError(401, "auth.recent_sign_in_required") }));
    renderAppAt("/settings/crm");
    await userEvent.click(await screen.findByRole("button", { name: "Add a key for HubSpot" }));
    const sheet = await screen.findByRole("dialog", { name: "Add a key for HubSpot" });
    await userEvent.type(within(sheet).getByLabelText("API key"), FAKE_TOKEN);
    await userEvent.click(within(sheet).getByRole("button", { name: "Save key" }));
    expect(
      await within(sheet).findByText("Sign in again to change a key; it needs a recent sign-in."),
    ).toBeTruthy();
  });

  it("CL-UI-03 a change someone else saved first is refused, said, and loaded again", async () => {
    const network = installNetwork(
      routes({ [SAVE_CRM]: () => apiError(409, "resource.conflict") }),
    );
    renderAppAt("/settings/crm");
    await userEvent.click(await screen.findByRole("switch", { name: "Use HubSpot" }));
    expect(await screen.findByText(/Someone else changed these settings just now/)).toBeTruthy();
    await waitFor(() => {
      expect(network.sent(CRM_SETTING).length).toBeGreaterThan(1);
    });
  });

  it("AC-F048-4 importing the do-not-contact list says how many domains were added", async () => {
    const network = installNetwork(
      routes({
        [CRMS]: () => json(200, { items: [RUNNING] }),
        [IMPORT]: () => json(200, { added: 12, alreadyListed: 3, invalid: 1, truncated: false }),
      }),
    );
    const section = await importOnce();
    await within(section).findByText(
      "Company domains added: 12. Already listed: 3. Not a domain: 1.",
    );
    expect(network.sent(IMPORT)).toHaveLength(1);
    expect(await violations()).toEqual([]);
  });

  it("CR-139 an import the CRM held too many domains for says only the first were added", async () => {
    installNetwork(
      routes({
        [CRMS]: () => json(200, { items: [RUNNING] }),
        [IMPORT]: () => json(200, { added: 1000, alreadyListed: 0, invalid: 0, truncated: true }),
      }),
    );
    const section = await importOnce();
    expect(
      await within(section).findByText(
        /only the first were added\. Add the rest with a CSV import/,
      ),
    ).toBeTruthy();
  });

  it.each([
    [
      "crm.not_enabled",
      409,
      "HubSpot is not running yet. Turn it on and add this workspace's token, then import again.",
    ],
    [
      "crm.key_refused",
      422,
      "HubSpot refused the token. Replace it with a working private app token, then import again.",
    ],
    ["crm.unavailable", 503, "HubSpot could not be reached just now. Try again in a few minutes."],
    [
      "auth.forbidden",
      403,
      "Only members who may launch campaigns can import the do-not-contact list. Ask an admin.",
    ],
  ])("AC-F048-4 an import that cannot run says why (%s)", async (code, status, text) => {
    installNetwork(routes({ [IMPORT]: () => apiError(status, code) }));
    const section = await importOnce();
    const alert = await within(section).findByRole("alert");
    expect(within(alert).getByText("The import did not run.")).toBeTruthy();
    expect(alert.textContent).toContain(text);
  });

  it("CL-UI-04 shows a problem when the CRMs cannot load", async () => {
    installNetwork(routes({ [CRMS]: () => apiError(403, "auth.forbidden") }));
    renderAppAt("/settings/crm");
    expect(await screen.findByText(/Only workspace admins can change these settings/)).toBeTruthy();
  });
});
