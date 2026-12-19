// T-079: Settings: discovery and Settings: contact finding (CR-071, CR-074)
// in jsdom. Every outside provider is off until the workspace turns it on
// and saves its own key, and keys are never shown back (AC-F036-3 and
// AC-F039-2). Which addresses may be enrolled is a choice (AC-F039-3).
// Fake keys only; nothing outside is called.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DISCOVERY, exa } from "./fixtures/companies.ts";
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

const DISCOVERY_SETTING = `GET ${API}/v1/settings/discovery`;
const SAVE_DISCOVERY = `PUT ${API}/v1/settings/discovery`;
const EXA_KEY = `PUT ${API}/v1/discovery/exa/key`;
const FORGET_EXA = `DELETE ${API}/v1/discovery/exa/key`;
const CONTACTS = `GET ${API}/v1/contacts/providers`;
const CONTACT_SETTING = `GET ${API}/v1/settings/contact_finding`;
const SAVE_CONTACT = `PUT ${API}/v1/settings/contact_finding`;
const ZEROBOUNCE_KEY = `PUT ${API}/v1/contacts/providers/zerobounce/key`;

function setting(section: string, value: Record<string, unknown>, version = 0) {
  return {
    setting: {
      section,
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

const RULES = { acceptRisky: false, allowFreeMail: false, finders: [], verifiers: [] };

function contactProviders(overrides: Record<string, Record<string, unknown>> = {}) {
  return {
    items: [
      {
        provider: "hunter",
        kind: "finder",
        name: "Hunter",
        enabled: false,
        key: null,
        ready: false,
        ...overrides["hunter"],
      },
      {
        provider: "zerobounce",
        kind: "verifier",
        name: "ZeroBounce",
        enabled: false,
        key: null,
        ready: false,
        ...overrides["zerobounce"],
      },
    ],
  };
}

function routes(extra: Routes = {}): Routes {
  return {
    ...readyRoutes(),
    [DISCOVERY]: () => json(200, { items: [exa()] }),
    [DISCOVERY_SETTING]: () => json(200, setting("discovery", { enabled: [] })),
    [CONTACTS]: () => json(200, contactProviders()),
    [CONTACT_SETTING]: () => json(200, setting("contact_finding", RULES)),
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

describe("Settings: discovery", () => {
  it("AC-F036-3 the settings page leads to discovery and contact finding", async () => {
    installNetwork(routes());
    const first = renderAppAt("/settings");
    const section = await screen.findByRole("region", { name: "Finding prospects" });
    await userEvent.click(within(section).getByRole("link", { name: "Open discovery" }));
    await screen.findByRole("heading", { level: 1, name: "Discovery" });
    expect(currentPath()).toBe("/settings/discovery");
    first.unmount();
    renderAppAt("/settings");
    await userEvent.click(await screen.findByRole("link", { name: "Open contact finding" }));
    await screen.findByRole("heading", { level: 1, name: "Contact finding" });
  });

  it("AC-F036-3 Exa is off with no key until the workspace turns it on", async () => {
    const network = installNetwork(
      routes({ [SAVE_DISCOVERY]: () => json(200, setting("discovery", { enabled: ["exa"] }, 1)) }),
    );
    renderAppAt("/settings/discovery");
    const row = await screen.findByRole("listitem", { name: "Exa" });
    expect(within(row).getByText("Off. No key yet.")).toBeTruthy();
    expect(await violations()).toEqual([]);
    await userEvent.click(within(row).getByRole("switch", { name: "Use Exa" }));
    await waitFor(() => {
      expect(network.sent(SAVE_DISCOVERY)[0]?.body).toEqual({
        value: { enabled: ["exa"] },
        version: 0,
      });
    });
    expect(network.sent(EXA_KEY)).toEqual([]);
  });

  it("CR-139 a Member sees discovery's settings but cannot change them", async () => {
    installNetwork(
      routes({
        [`GET ${API}/v1/auth/access`]: () =>
          json(200, {
            access: { role: "member", isOwner: false, permissions: ["settings.read"] },
          }),
      }),
    );
    renderAppAt("/settings/discovery");
    expect(await screen.findByText("Only Owners and Admins can change these")).toBeTruthy();
    const row = await screen.findByRole("listitem", { name: "Exa" });
    // A disabled fieldset turns them off without their own disabled attribute.
    expect(within(row).getByRole("switch", { name: "Use Exa" }).matches(":disabled")).toBe(true);
    expect(
      within(row).getByRole("button", { name: "Add a key for Exa" }).matches(":disabled"),
    ).toBe(true);
  });

  it("AC-F036-3 saves the workspace's Exa key, shown only masked, and forgets it", async () => {
    const network = installNetwork(
      routes({
        [EXA_KEY]: () => json(200, { items: [exa({ key: "••••a1b2" })] }),
        [FORGET_EXA]: () => json(200, { items: [exa()] }),
      }),
    );
    renderAppAt("/settings/discovery");
    await userEvent.click(await screen.findByRole("button", { name: "Add a key for Exa" }));
    const sheet = await screen.findByRole("dialog", { name: "Add a key for Exa" });
    await userEvent.type(within(sheet).getByLabelText("API key"), "fake-exa-key-a1b2");
    // What the API answers once the key is saved and Exa turned on.
    network.routes[DISCOVERY] = () =>
      json(200, { items: [exa({ enabled: true, key: "••••a1b2", ready: true })] });
    network.routes[DISCOVERY_SETTING] = () =>
      json(200, setting("discovery", { enabled: ["exa"] }, 1));
    await userEvent.click(within(sheet).getByRole("button", { name: "Save key" }));
    await waitFor(() => {
      expect(network.sent(EXA_KEY)[0]?.body).toEqual({ key: "fake-exa-key-a1b2" });
    });
    const row = await screen.findByRole("listitem", { name: "Exa" });
    await within(row).findByText("On, with this workspace's key ••••a1b2.");
    expect(document.body.textContent).not.toContain("fake-exa-key-a1b2");
    await userEvent.click(within(row).getByRole("button", { name: "Forget the key for Exa" }));
    // CR-139: a forgotten key cannot be shown again, so it asks first.
    await userEvent.click(await screen.findByRole("button", { name: "Forget key" }));
    await waitFor(() => {
      expect(network.sent(FORGET_EXA)).toHaveLength(1);
    });
  });

  it("CL-UI-03 a key that needs a recent sign-in says so", async () => {
    installNetwork(routes({ [EXA_KEY]: () => apiError(401, "auth.recent_sign_in_required") }));
    renderAppAt("/settings/discovery");
    await userEvent.click(await screen.findByRole("button", { name: "Add a key for Exa" }));
    const sheet = await screen.findByRole("dialog", { name: "Add a key for Exa" });
    await userEvent.type(within(sheet).getByLabelText("API key"), "fake-exa-key");
    await userEvent.click(within(sheet).getByRole("button", { name: "Save key" }));
    expect(
      await within(sheet).findByText("Sign in again to change a key; it needs a recent sign-in."),
    ).toBeTruthy();
  });

  it("CL-UI-04 shows a problem when the providers cannot load", async () => {
    installNetwork(routes({ [DISCOVERY]: () => apiError(403, "auth.forbidden") }));
    renderAppAt("/settings/discovery");
    expect(await screen.findByText(/Only workspace admins can change these settings/)).toBeTruthy();
  });
});

describe("Settings: contact finding", () => {
  it("AC-F039-3 only valid addresses by default; risky and free mail addresses are allowed by choice", async () => {
    const network = installNetwork(
      routes({
        [SAVE_CONTACT]: () =>
          json(200, setting("contact_finding", { ...RULES, acceptRisky: true }, 1)),
      }),
    );
    renderAppAt("/settings/contact-finding");
    const risky = await screen.findByRole("switch", { name: "Enrol risky addresses" });
    const freeMail = screen.getByRole("switch", { name: "Enrol free mail addresses" });
    expect(risky.getAttribute("aria-checked")).toBe("false");
    expect(freeMail.getAttribute("aria-checked")).toBe("false");
    expect(await violations()).toEqual([]);
    await userEvent.click(risky);
    await waitFor(() => {
      expect(network.sent(SAVE_CONTACT)[0]?.body).toEqual({
        value: { ...RULES, acceptRisky: true },
        version: 0,
      });
    });
    await screen.findByText("Risky addresses can be enrolled.");
  });

  it("AC-F039-2 Hunter and ZeroBounce stay off until turned on, each with the workspace's own key", async () => {
    const network = installNetwork(
      routes({
        [SAVE_CONTACT]: () =>
          json(200, setting("contact_finding", { ...RULES, verifiers: ["zerobounce"] }, 1)),
        [ZEROBOUNCE_KEY]: () => json(200, contactProviders({ zerobounce: { key: "••••9f3c" } })),
      }),
    );
    renderAppAt("/settings/contact-finding");
    const hunter = await screen.findByRole("listitem", { name: "Hunter" });
    expect(within(hunter).getByText("Off. No key yet.")).toBeTruthy();
    expect(within(hunter).getByText(/Finds a person's work address/)).toBeTruthy();
    const zerobounce = screen.getByRole("listitem", { name: "ZeroBounce" });
    await userEvent.click(within(zerobounce).getByRole("switch", { name: "Use ZeroBounce" }));
    await waitFor(() => {
      expect(network.sent(SAVE_CONTACT)[0]?.body).toEqual({
        value: { ...RULES, verifiers: ["zerobounce"] },
        version: 0,
      });
    });
    await userEvent.click(
      within(zerobounce).getByRole("button", { name: "Add a key for ZeroBounce" }),
    );
    const sheet = await screen.findByRole("dialog", { name: "Add a key for ZeroBounce" });
    await userEvent.type(within(sheet).getByLabelText("API key"), "fake-zerobounce-key");
    await userEvent.click(within(sheet).getByRole("button", { name: "Save key" }));
    await waitFor(() => {
      expect(network.sent(ZEROBOUNCE_KEY)[0]?.body).toEqual({ key: "fake-zerobounce-key" });
    });
  });

  it("AC-F039-2 a provider turned on without a key says it does not run yet", async () => {
    installNetwork(
      routes({
        [CONTACTS]: () => json(200, contactProviders({ hunter: { enabled: true } })),
        [CONTACT_SETTING]: () =>
          json(200, setting("contact_finding", { ...RULES, finders: ["hunter"] }, 2)),
      }),
    );
    renderAppAt("/settings/contact-finding");
    const hunter = await screen.findByRole("listitem", { name: "Hunter" });
    expect(within(hunter).getByText("Needs a key")).toBeTruthy();
    expect(
      within(hunter).getByText("On, but it does not run until you add this workspace's own key."),
    ).toBeTruthy();
  });

  it("CL-UI-03 a change someone else saved first is refused, said, and loaded again", async () => {
    const network = installNetwork(
      routes({ [SAVE_CONTACT]: () => apiError(409, "resource.conflict") }),
    );
    renderAppAt("/settings/contact-finding");
    await userEvent.click(await screen.findByRole("switch", { name: "Enrol free mail addresses" }));
    expect(await screen.findByText(/Someone else changed these settings just now/)).toBeTruthy();
    await waitFor(() => {
      expect(network.sent(CONTACT_SETTING).length).toBeGreaterThan(1);
    });
  });

  it("CL-UI-04 shows a problem when contact finding cannot load", async () => {
    installNetwork(routes({ [CONTACT_SETTING]: () => apiError(500, "internal.unexpected") }));
    renderAppAt("/settings/contact-finding");
    expect(
      await screen.findByText(
        "Try again in a moment. If it keeps happening, quote reference cor_test when you ask for help.",
      ),
    ).toBeTruthy();
  });
});
