// T-021: the provider apps screen (F-017 screens: Settings: provider apps)
// in jsdom: loading, empty, error and listed states, the Testing warning and
// health, adding and editing an app with only the fields that fit its
// provider, disabling one, and instance apps for instance admins only.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  API,
  SESSION,
  apiError,
  installNetwork,
  json,
  readyRoutes,
  type Routes,
} from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

const LIST = `GET ${API}/v1/provider-apps`;
const REDIRECT = `${API}/v1/mailboxes/oauth/callback`;

function app(overrides: Record<string, unknown> = {}) {
  return {
    id: "app_01JD0000000000000000000001",
    provider: "google",
    name: "Brightside Google",
    scope: "workspace",
    clientId: "brightside.apps.googleusercontent.com",
    secretMasked: "••••4f2a",
    audience: "internal",
    publishingStatus: null,
    tenantId: null,
    pubsubTopic: null,
    secretExpiresOn: null,
    disabled: false,
    brokenAt: null,
    redirectUri: REDIRECT,
    health: {
      status: "active",
      usable: true,
      mailboxes: 2,
      refreshFailures: 0,
      secretExpiresInDays: null,
    },
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

const APPS = [
  app(),
  app({
    id: "app_01JD0000000000000000000002",
    name: "Client X Google",
    secretMasked: "••••91c0",
    audience: "external",
    publishingStatus: "testing",
    health: {
      status: "testing",
      usable: true,
      mailboxes: 2,
      refreshFailures: 3,
      secretExpiresInDays: null,
    },
  }),
  app({
    id: "app_01JD0000000000000000000003",
    provider: "microsoft",
    name: "Footnote Microsoft",
    scope: "instance",
    audience: "multi_tenant",
    secretExpiresOn: "2026-12-08",
    health: {
      status: "secret_expiring",
      usable: true,
      mailboxes: 1,
      refreshFailures: 1,
      secretExpiresInDays: 23,
    },
  }),
];

function routes(items: unknown[] = APPS, extra: Routes = {}): Routes {
  return {
    ...readyRoutes(),
    [LIST]: () => json(200, { items, redirectUri: REDIRECT }),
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

describe("the provider apps screen", () => {
  it("AC-F017-3 AC-F017-4 lists the workspace's apps, then the instance's, with health and warnings", async () => {
    installNetwork(routes());
    renderAppAt("/settings/provider-apps");
    const table = await screen.findByRole("table");
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((row) => within(row).getAllByRole("cell")[0]?.textContent)).toEqual([
      "Brightside GoogleGoogle, Internal, secret ending 4f2a",
      "Client X GoogleGoogle, External, secret ending 91c0",
      "Footnote MicrosoftMicrosoft, multi-tenant, secret expires 8 Dec 2026",
    ]);
    expect(within(rows[0] as HTMLElement).getByText("This workspace")).toBeTruthy();
    expect(within(rows[2] as HTMLElement).getByText("Instance")).toBeTruthy();
    expect(within(rows[0] as HTMLElement).getByText("No refresh failures")).toBeTruthy();
    expect(within(rows[1] as HTMLElement).getByText("3 refresh failures")).toBeTruthy();
    expect(within(rows[2] as HTMLElement).getByText("1 refresh failure")).toBeTruthy();
    expect(within(rows[1] as HTMLElement).getByText("Testing")).toBeTruthy();
    expect(within(rows[2] as HTMLElement).getByText("Secret expires in 23 days")).toBeTruthy();
    expect(screen.getByText("Client X Google is in Testing mode.")).toBeTruthy();
    expect(screen.getByText("Footnote Microsoft's client secret expires in 23 days.")).toBeTruthy();
    // Not an instance admin: no actions on the instance's app.
    expect(screen.queryByRole("button", { name: "Actions for Footnote Microsoft" })).toBeNull();
    expect(screen.getByRole("button", { name: "Actions for Brightside Google" })).toBeTruthy();
    expect(await violations()).toEqual([]);
  });

  it("CL-UI-04 shows the empty state with the one action, and the problem when loading fails", async () => {
    const network = installNetwork(routes([]));
    renderAppAt("/settings/provider-apps");
    await screen.findByRole("heading", { name: "No provider apps yet" });
    expect(screen.getByRole("button", { name: "Add a provider app" })).toBeTruthy();
    network.routes[LIST] = () => apiError(403, "auth.forbidden", { permission: "settings.read" });
    await userEvent.click(screen.getByRole("link", { name: "Back to settings" }));
    await screen.findByRole("heading", { level: 1, name: "Settings" });
    await userEvent.click(screen.getByRole("link", { name: "Open provider apps" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText(/Only workspace admins can change provider apps/)).toBeTruthy();
  });

  it("AC-F017-1 AC-F017-2 adds a Google app: the redirect URI, then only Google's fields", async () => {
    const network = installNetwork(
      routes([], { [`POST ${API}/v1/provider-apps`]: () => json(201, { providerApp: APPS[1] }) }),
    );
    renderAppAt("/settings/provider-apps");
    await userEvent.click(await screen.findByRole("button", { name: "Add a provider app" }));
    const sheet = await screen.findByRole("dialog", { name: "Add a provider app" });
    expect(within(sheet).getByLabelText<HTMLInputElement>("Redirect URI").value).toBe(REDIRECT);
    expect(within(sheet).queryByText("Who may use it")).toBeNull();
    expect(within(sheet).queryByLabelText("Directory (tenant) id")).toBeNull();
    const add = within(sheet).getByRole("button", { name: "Add app" });
    expect((add as HTMLButtonElement).disabled).toBe(true);
    await userEvent.type(within(sheet).getByLabelText("Name"), "Client X Google");
    await userEvent.type(
      within(sheet).getByLabelText("Client id"),
      "client-x.apps.googleusercontent.com",
    );
    await userEvent.type(within(sheet).getByLabelText("Client secret"), "GOCSPX-fake-secret");
    await userEvent.click(within(sheet).getByRole("radio", { name: /External/ }));
    await userEvent.click(within(sheet).getByRole("radio", { name: /Testing/ }));
    await userEvent.type(
      within(sheet).getByLabelText("Pub/Sub topic (optional)"),
      "projects/acme-mail/topics/push",
    );
    await userEvent.click(add);
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(network.sent(`POST ${API}/v1/provider-apps`)[0]?.body).toEqual({
      provider: "google",
      name: "Client X Google",
      clientId: "client-x.apps.googleusercontent.com",
      clientSecret: "GOCSPX-fake-secret",
      audience: "external",
      publishingStatus: "testing",
      pubsubTopic: "projects/acme-mail/topics/push",
    });
    expect(network.sent(LIST).length).toBeGreaterThan(1);
  });

  it("AC-F017-1 an instance admin adds a single-tenant Microsoft app for every workspace", async () => {
    const network = installNetwork(
      routes([], {
        [`GET ${API}/v1/auth/session`]: () =>
          json(200, { session: { ...SESSION, instanceAdmin: true } }),
        [`POST ${API}/v1/provider-apps/instance`]: () => json(201, { providerApp: APPS[2] }),
      }),
    );
    renderAppAt("/settings/provider-apps");
    await userEvent.click(await screen.findByRole("button", { name: "Add a provider app" }));
    const sheet = await screen.findByRole("dialog", { name: "Add a provider app" });
    await userEvent.click(within(sheet).getByRole("radio", { name: "Microsoft" }));
    await userEvent.click(
      within(sheet).getByRole("radio", { name: "Every workspace on this instance" }),
    );
    await userEvent.type(within(sheet).getByLabelText("Name"), "Footnote Microsoft");
    await userEvent.type(within(sheet).getByLabelText("Client id"), "0b6c3f5e");
    await userEvent.type(within(sheet).getByLabelText("Client secret"), "fake~secret");
    await userEvent.click(within(sheet).getByRole("radio", { name: /One organisation only/ }));
    expect(within(sheet).queryByLabelText("Pub/Sub topic (optional)")).toBeNull();
    await userEvent.type(within(sheet).getByLabelText("Directory (tenant) id"), "contoso.com");
    await userEvent.click(within(sheet).getByRole("button", { name: "Add app" }));
    await waitFor(() => {
      expect(network.sent(`POST ${API}/v1/provider-apps/instance`)).toHaveLength(1);
    });
    expect(network.sent(`POST ${API}/v1/provider-apps/instance`)[0]?.body).toEqual({
      provider: "microsoft",
      name: "Footnote Microsoft",
      clientId: "0b6c3f5e",
      clientSecret: "fake~secret",
      audience: "single_tenant",
      tenantId: "contoso.com",
      secretExpiresOn: null,
    });
  });

  it("AC-F017-1 edits an app, keeping the saved secret, and shows what the API refused", async () => {
    const path = `PATCH ${API}/v1/provider-apps/${APPS[0]?.id as string}`;
    const network = installNetwork(
      routes(APPS, {
        [path]: () =>
          apiError(409, "provider_app.name_taken", {}, "Server words the app does not show."),
      }),
    );
    renderAppAt("/settings/provider-apps");
    await userEvent.click(
      await screen.findByRole("button", { name: "Actions for Brightside Google" }),
    );
    await userEvent.click(await screen.findByRole("menuitem", { name: "Edit" }));
    const sheet = await screen.findByRole("dialog", { name: "Edit Brightside Google" });
    expect(
      within(sheet).getByText("Leave empty to keep the saved secret (••••4f2a)."),
    ).toBeTruthy();
    expect(
      within(sheet).getByRole<HTMLButtonElement>("radio", { name: "Microsoft" }).disabled,
    ).toBe(true);
    const name = within(sheet).getByLabelText("Name");
    await userEvent.clear(name);
    await userEvent.type(name, "Client X Google");
    await userEvent.click(within(sheet).getByRole("button", { name: "Save app" }));
    expect(await within(sheet).findByText(/Another provider app here has this name/)).toBeTruthy();
    expect(network.sent(path)[0]?.body).toEqual({
      name: "Client X Google",
      clientId: APPS[0]?.clientId,
      audience: "internal",
      publishingStatus: null,
      pubsubTopic: null,
    });
  });

  it("AC-F017-1 disables an app from its row", async () => {
    const path = `PATCH ${API}/v1/provider-apps/${APPS[1]?.id as string}`;
    const network = installNetwork(
      routes(APPS, { [path]: () => json(200, { providerApp: { ...APPS[1], disabled: true } }) }),
    );
    renderAppAt("/settings/provider-apps");
    await userEvent.click(
      await screen.findByRole("button", { name: "Actions for Client X Google" }),
    );
    await userEvent.click(await screen.findByRole("menuitem", { name: "Disable" }));
    await waitFor(() => {
      expect(network.sent(path)[0]?.body).toEqual({ disabled: true });
    });
    expect(
      await screen.findByText("Client X Google is disabled. No new mailbox connects through it."),
    ).toBeTruthy();
  });

  it("CR-126 the redirect URI has Copy beside it and the provider's step-by-step guide", async () => {
    installNetwork(routes([]));
    renderAppAt("/settings/provider-apps");
    await userEvent.click(await screen.findByRole("button", { name: "Add a provider app" }));
    const sheet = await screen.findByRole("dialog", { name: "Add a provider app" });
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await userEvent.click(within(sheet).getByRole("button", { name: "Copy the redirect URI" }));
    expect(writeText).toHaveBeenCalledWith(REDIRECT);
    const guide = within(sheet).getByRole("link", { name: /Step by step in Google Cloud/ });
    expect(guide.getAttribute("href")).toMatch(/docs\/self-hosting\/google\.md$/);
  });
});
