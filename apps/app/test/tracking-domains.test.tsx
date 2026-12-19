// T-057: Settings: tracking domains in jsdom (AC-F045-1, AC-F045-3). Adding
// a domain shows the CNAME to add and Pending; Check now shows Active; a
// paused domain says new emails are not tracked through it; instance
// admins connect Cloudflare for SaaS, the token never shown back. Removing
// warns that unsubscribe links keep working while the CNAME stays (T-085).
// Fake hostnames and tokens only; nothing outside is called.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { TRACKING_DOMAIN_REMOVED_KEEP_DAYS } from "@ce/core/constants";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  API,
  apiError,
  installNetwork,
  json,
  readyRoutes,
  SESSION,
  type Routes,
} from "./fixtures/fake-api.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

const LIST = `GET ${API}/v1/tracking-domains`;
const ADD = `POST ${API}/v1/tracking-domains`;
const SETUP = `GET ${API}/v1/tracking-domains/setup`;
const SAVE_SETUP = `PUT ${API}/v1/tracking-domains/setup`;
const TRACKING_SETTING = `GET ${API}/v1/settings/tracking`;
const SAVE_TRACKING = `PUT ${API}/v1/settings/tracking`;
const TARGET = "track.coldmailer.example";
const ID = "dom_01JD0000000000000000000001";

function domain(overrides: Record<string, unknown> = {}) {
  return {
    id: ID,
    hostname: "track.brightside.example",
    websiteUrl: "https://brightside.example",
    status: "pending",
    problem: "cname_pending",
    hostnameStatus: "pending",
    certificateStatus: "pending_validation",
    checkedAt: 1,
    activeSince: null,
    pausedSince: null,
    cname: { type: "CNAME", host: "track.brightside.example", value: TARGET },
    tracking: false,
    ...overrides,
  };
}

function list(items: unknown[], configured = true) {
  return { items, max: 5, setup: { configured, cnameTarget: configured ? TARGET : null } };
}

const TRACKING = {
  enabled: false,
  opens: false,
  clicks: false,
  untrackedLinks: [],
  retentionDays: 90,
};

function trackingSetting(value: Record<string, unknown>, version = 0) {
  return {
    setting: {
      section: "tracking",
      scope: "workspace",
      layer: "workspace",
      value,
      source: version === 0 ? "default" : "workspace",
      version,
      updatedAt: null,
      updatedBy: null,
      limits: [],
    },
  };
}

function routes(extra: Routes = {}): Routes {
  return {
    ...readyRoutes(),
    [LIST]: () => json(200, list([])),
    [TRACKING_SETTING]: () => json(200, trackingSetting(TRACKING)),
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

describe("Settings: tracking domains", () => {
  it("AC-F045-1 the settings page leads to tracking domains", async () => {
    installNetwork(routes());
    renderAppAt("/settings");
    const section = await screen.findByRole("region", { name: "Tracking" });
    await userEvent.click(within(section).getByRole("link", { name: "Open tracking domains" }));
    await screen.findByRole("heading", { level: 1, name: "Tracking domains" });
    expect(currentPath()).toBe("/settings/tracking-domains");
    expect(await screen.findByText("No tracking domains yet")).toBeTruthy();
  });

  it("CR-139 tracking is off until the workspace turns it on here, keeping its other values", async () => {
    const network = installNetwork(
      routes({
        [SAVE_TRACKING]: () => json(200, trackingSetting({ ...TRACKING, enabled: true }, 1)),
      }),
    );
    renderAppAt("/settings/tracking-domains");
    const section = await screen.findByRole("region", { name: "Open and click tracking" });
    const allow = await within(section).findByRole("switch", { name: "Allow tracking" });
    expect(allow.getAttribute("aria-checked")).toBe("false");
    expect(within(section).getByRole("switch", { name: "Track opens" }).matches(":disabled")).toBe(
      true,
    );
    expect(await violations()).toEqual([]);
    await userEvent.click(allow);
    await waitFor(() => {
      expect(network.sent(SAVE_TRACKING)[0]?.body).toEqual({
        value: { ...TRACKING, enabled: true },
        version: 0,
      });
    });
    expect(await screen.findByText("Allow tracking is on.")).toBeTruthy();
  });

  it("AC-F045-1 adding a domain shows the CNAME to add and Pending, then Active after Check now", async () => {
    const network = installNetwork(routes({ [ADD]: () => json(201, { domain: domain() }) }));
    renderAppAt("/settings/tracking-domains");
    const form = await screen.findByRole("form", { name: "Add a tracking domain" });
    await userEvent.type(within(form).getByLabelText("Hostname"), "track.brightside.example");
    network.routes[LIST] = () => json(200, list([domain()]));
    await userEvent.click(within(form).getByRole("button", { name: "Add tracking domain" }));
    await waitFor(() => {
      expect(network.sent(ADD)).toHaveLength(1);
    });
    expect(network.sent(ADD)[0]?.body).toEqual({ hostname: "track.brightside.example" });
    const row = await screen.findByRole("row", { name: /track\.brightside\.example/ });
    expect(within(row).getByText("Pending")).toBeTruthy();
    const records = screen.getByRole("region", { name: "Records to add" });
    expect(within(records).getByDisplayValue(TARGET)).toBeTruthy();
    expect(within(records).getByDisplayValue("track.brightside.example")).toBeTruthy();
    expect(await violations()).toEqual([]);

    const active = domain({ status: "active", problem: null, tracking: true });
    network.routes[`POST ${API}/v1/tracking-domains/${ID}/check`] = () =>
      json(200, { domain: active });
    network.routes[LIST] = () => json(200, list([active]));
    await userEvent.click(within(row).getByRole("button", { name: /Actions for/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Check now" }));
    await waitFor(() => {
      expect(screen.queryByRole("region", { name: "Records to add" })).toBeNull();
    });
    const after = screen.getByRole("row", { name: /track\.brightside\.example/ });
    expect(within(after).getByText("Active")).toBeTruthy();
  });

  it("AC-F045-3 a paused domain says new emails are not tracked through it, and what to fix", async () => {
    installNetwork(
      routes({
        [LIST]: () =>
          json(200, list([domain({ status: "paused", problem: "cname_moved", pausedSince: 2 })])),
      }),
    );
    renderAppAt("/settings/tracking-domains");
    const records = await screen.findByRole("region", { name: "Records to add" });
    expect(within(records).getByText(/not tracked through a paused domain/)).toBeTruthy();
    expect(within(records).getByText(/now points somewhere else/)).toBeTruthy();
    expect(screen.getByText("Paused")).toBeTruthy();
  });

  it("T-085 the removal confirmation says unsubscribe links keep working, and that the CNAME must stay", async () => {
    const active = domain({ status: "active", problem: null, tracking: true, activeSince: 1 });
    const REMOVE = `DELETE ${API}/v1/tracking-domains/${ID}`;
    const network = installNetwork(
      routes({
        [LIST]: () => json(200, list([active])),
        [REMOVE]: () => json(200, { removed: { id: ID } }),
      }),
    );
    renderAppAt("/settings/tracking-domains");
    const row = await screen.findByRole("row", { name: /track\.brightside\.example/ });
    await userEvent.click(within(row).getByRole("button", { name: /Actions for/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Remove" }));
    const dialog = await screen.findByRole("dialog", { name: "Remove track.brightside.example?" });
    const text = dialog.textContent;
    expect(text).toContain(
      `unsubscribe links keep working for ${String(TRACKING_DOMAIN_REMOVED_KEEP_DAYS)} days`,
    );
    expect(text).toContain("CNAME record still points to Cloudflare");
    expect(await violations()).toEqual([]);
    network.routes[LIST] = () => json(200, list([]));
    await userEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
    await waitFor(() => {
      expect(network.sent(REMOVE)).toHaveLength(1);
    });
    expect(await screen.findByText("track.brightside.example removed.")).toBeTruthy();
  });

  it("CR-145 changing where a domain's home page sends visitors saves the new website", async () => {
    const active = domain({ status: "active", problem: null, tracking: true, activeSince: 1 });
    const UPDATE = `PATCH ${API}/v1/tracking-domains/${ID}`;
    const network = installNetwork(
      routes({
        [LIST]: () => json(200, list([active])),
        [UPDATE]: () =>
          json(200, { domain: { ...active, websiteUrl: "https://www.brightside.example" } }),
      }),
    );
    renderAppAt("/settings/tracking-domains");
    const row = await screen.findByRole("row", { name: /track\.brightside\.example/ });
    await userEvent.click(within(row).getByRole("button", { name: /Actions for/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Change website" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Where track.brightside.example sends visitors",
    });
    const field = within(dialog).getByLabelText("Website (https)");
    await userEvent.clear(field);
    await userEvent.type(field, "https://www.brightside.example");
    expect(await violations()).toEqual([]);
    await userEvent.click(within(dialog).getByRole("button", { name: "Save website" }));
    await waitFor(() => {
      expect(network.sent(UPDATE)[0]?.body).toEqual({
        websiteUrl: "https://www.brightside.example",
      });
    });
    expect(
      await screen.findByText(
        "track.brightside.example now sends visitors to the website you named.",
      ),
    ).toBeTruthy();
  });

  it("AC-F045-1 before the instance is set up, members are told to ask an instance admin", async () => {
    installNetwork(routes({ [LIST]: () => json(200, list([], false)) }));
    renderAppAt("/settings/tracking-domains");
    expect(
      await screen.findByText(/An instance admin has to connect Cloudflare for SaaS/),
    ).toBeTruthy();
    const form = screen.getByRole("form", { name: "Add a tracking domain" });
    expect(within(form).getByLabelText("Hostname")).toHaveProperty("disabled", true);
    expect(
      screen.queryByRole("region", { name: "Cloudflare for SaaS (this instance)" }),
    ).toBeNull();
  });

  it("AC-F045-1 an instance admin connects Cloudflare for SaaS; the token is shown only masked", async () => {
    const connected = {
      configured: true,
      zoneId: "zone-1",
      zoneName: "coldmailer.example",
      cnameTarget: TARGET,
      masked: "••••9c1d",
    };
    const network = installNetwork(
      routes({
        [`GET ${API}/v1/auth/session`]: () =>
          json(200, { session: { ...SESSION, instanceAdmin: true } }),
        [LIST]: () => json(200, list([], false)),
        [SETUP]: () =>
          json(200, {
            configured: false,
            zoneId: null,
            zoneName: null,
            cnameTarget: null,
            masked: null,
          }),
        [SAVE_SETUP]: () => json(200, connected),
      }),
    );
    renderAppAt("/settings/tracking-domains");
    const form = await screen.findByRole("form", { name: "Cloudflare for SaaS (this instance)" });
    await userEvent.type(within(form).getByLabelText("Zone id"), "zone-1");
    await userEvent.type(within(form).getByLabelText("API token"), "fake-token-9c1d");
    network.routes[SETUP] = () => json(200, connected);
    network.routes[LIST] = () => json(200, list([]));
    await userEvent.click(within(form).getByRole("button", { name: "Test and save" }));
    await screen.findByText("API token ••••9c1d");
    expect(network.sent(SAVE_SETUP)[0]?.body).toEqual({
      zoneId: "zone-1",
      token: "fake-token-9c1d",
    });
    expect(screen.getByText(/Connected to the zone coldmailer\.example/)).toBeTruthy();
    expect(document.body.textContent).not.toContain("fake-token-9c1d");
  });

  it("CL-UI-03 a refusal says what happened; CL-UI-04 a list that cannot load says so", async () => {
    const network = installNetwork(
      routes({
        [ADD]: () =>
          apiError(409, "tracking_domain.already_added", {}, "Server words the app does not show."),
      }),
    );
    const first = renderAppAt("/settings/tracking-domains");
    const form = await screen.findByRole("form", { name: "Add a tracking domain" });
    await userEvent.type(within(form).getByLabelText("Hostname"), "track.taken.example");
    await userEvent.click(within(form).getByRole("button", { name: "Add tracking domain" }));
    expect(
      await screen.findByText(
        "This hostname is already a tracking domain. Pick another subdomain.",
      ),
    ).toBeTruthy();
    first.unmount();
    network.routes[LIST] = () => apiError(500, "internal.unexpected", {}, "Something broke.");
    renderAppAt("/settings/tracking-domains");
    expect(await screen.findByRole("alert")).toBeTruthy();
  });
});
