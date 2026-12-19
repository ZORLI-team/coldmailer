// T-028: the Sending domains screen (F-022 screens) in jsdom: each record's
// result and the exact record to copy for a failing one (AC-F022-1), adding
// a domain and checking one now (AC-F022-2), the main domain kept out of
// cold campaigns (AC-F022-3), writing a record through Cloudflare
// (AC-F022-4), and loading, empty and error states (CL-UI-04).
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
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

const LIST = `GET ${API}/v1/domains`;
const ADD = `POST ${API}/v1/domains`;
const SETTING = `GET ${API}/v1/settings/sending_domains`;
const SAVE_SETTING = `PUT ${API}/v1/settings/sending_domains`;
const PASSING_ID = "dom_01JD0000000000000000000001";
const FAILING_ID = "dom_01JD0000000000000000000002";

const pass = (kind: string) => ({
  kind,
  status: "pass",
  problem: null,
  found: [],
  selector: null,
  fix: null,
});

function domain(overrides: Record<string, unknown> = {}) {
  return {
    id: PASSING_ID,
    domain: "getbrightside.co",
    status: "passing",
    dkimSelector: null,
    checkedAt: 1,
    failingSince: null,
    main: false,
    sendsPaused: false,
    mailboxes: { addresses: ["hello@getbrightside.co"], max: 3 },
    records: ["mx", "spf", "dkim", "dmarc"].map(pass),
    ...overrides,
  };
}

const FAILING = domain({
  id: FAILING_ID,
  domain: "trybrightside.co",
  status: "failing",
  sendsPaused: true,
  mailboxes: { addresses: ["sam@trybrightside.co", "alex@trybrightside.co"], max: 3 },
  records: [
    pass("mx"),
    pass("spf"),
    pass("dkim"),
    {
      kind: "dmarc",
      status: "missing",
      problem: null,
      found: [],
      selector: null,
      fix: {
        type: "TXT",
        host: "_dmarc.trybrightside.co",
        value: "v=DMARC1; p=none",
        writable: true,
      },
    },
  ],
});

function list(overrides: Record<string, unknown> = {}) {
  return {
    items: [domain(), FAILING],
    suggestions: ["brightside.com"],
    mainDomain: null,
    cloudflare: { connected: false, masked: null },
    ...overrides,
  };
}

function setting(mainDomain: string | null, version = 0) {
  return {
    setting: {
      section: "sending_domains",
      scope: "workspace",
      layer: "workspace",
      value: { mainDomain },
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
    [LIST]: () => json(200, list()),
    [SETTING]: () => json(200, setting(null)),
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

describe("the sending domains screen", () => {
  it("AC-F022-1 shows each record's result, and the exact record to add for a failing domain", async () => {
    installNetwork(routes());
    renderAppAt("/mailboxes/domains");
    await screen.findByRole("heading", { level: 1, name: "Sending domains" });
    const table = await screen.findByRole("table", {
      name: "Sending domains and their DNS checks",
    });
    const failing = within(table).getByRole("row", { name: /trybrightside\.co/ });
    expect(within(failing).getByText("Missing")).toBeTruthy();
    expect(within(failing).getByText("Sends paused")).toBeTruthy();
    expect(within(failing).getByText("2 of 3 mailboxes")).toBeTruthy();
    expect(within(table).getByRole("row", { name: /getbrightside\.co/ })).toBeTruthy();
    const fixes = screen.getByRole("region", { name: "What to fix" });
    expect(within(fixes).getByText("DMARC for trybrightside.co")).toBeTruthy();
    expect(within(fixes).getByDisplayValue("_dmarc.trybrightside.co")).toBeTruthy();
    expect(within(fixes).getByDisplayValue("v=DMARC1; p=none")).toBeTruthy();
    expect(
      within(fixes).getByRole("button", { name: "Copy value of DMARC for trybrightside.co" }),
    ).toBeTruthy();
    // Without a Cloudflare token, nothing offers to write it.
    expect(within(fixes).queryByRole("button", { name: "Write with Cloudflare" })).toBeNull();
    expect(await violations()).toEqual([]);
  });

  it("CR-129 copies a failing record's host as well as its value", async () => {
    installNetwork(routes());
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderAppAt("/mailboxes/domains");
    const fixes = await screen.findByRole("region", { name: "What to fix" });
    const host = within(fixes).getByRole("button", {
      name: "Copy host of DMARC for trybrightside.co",
    });
    expect(host.textContent).toBe("Copy host");
    await userEvent.click(host);
    expect(writeText).toHaveBeenCalledWith("_dmarc.trybrightside.co");
    await userEvent.click(
      within(fixes).getByRole("button", { name: "Copy value of DMARC for trybrightside.co" }),
    );
    expect(writeText).toHaveBeenLastCalledWith("v=DMARC1; p=none");
    await screen.findAllByText("Copied.");
    expect(within(fixes).queryByRole("button", { name: "Write with Cloudflare" })).toBeNull();
    expect(await violations()).toEqual([]);
  });

  it("CR-145 a failing DKIM record is checked again under the selector the person names", async () => {
    const dkimFailing = {
      ...FAILING,
      records: [
        pass("mx"),
        pass("spf"),
        { kind: "dkim", status: "missing", problem: null, found: [], selector: null, fix: null },
        pass("dmarc"),
      ],
    };
    const SELECTOR = `PATCH ${API}/v1/domains/${FAILING_ID}`;
    const network = installNetwork(
      routes({
        [LIST]: () => json(200, list({ items: [domain(), dkimFailing] })),
        [SELECTOR]: () => json(200, { domain: { ...dkimFailing, dkimSelector: "selector1" } }),
      }),
    );
    renderAppAt("/mailboxes/domains");
    const form = await screen.findByRole("form", { name: "DKIM selector for trybrightside.co" });
    await userEvent.type(
      within(form).getByRole("textbox", { name: "DKIM selector" }),
      " selector1 ",
    );
    await userEvent.click(within(form).getByRole("button", { name: "Check with this selector" }));
    await waitFor(() => {
      expect(network.sent(SELECTOR)[0]?.body).toEqual({ dkimSelector: "selector1" });
    });
    expect(await violations()).toEqual([]);
  });

  it("CR-129 links back to all mailboxes and domains, wherever the person came from", async () => {
    installNetwork(routes());
    renderAppAt("/mailboxes/domains");
    await screen.findByRole("heading", { level: 1, name: "Sending domains" });
    const back = screen.getByRole("link", { name: "All mailboxes and domains" });
    expect(back.getAttribute("href")).toBe("/mailboxes");
    expect(screen.queryByRole("link", { name: /connect a mailbox/i })).toBeNull();
  });

  it("AC-F022-2 adds a domain (typed, or a mailbox's), and checks one now", async () => {
    const network = installNetwork(
      routes({
        [ADD]: () => json(201, { domain: domain({ domain: "brightside.com" }) }),
        [`POST ${API}/v1/domains/${FAILING_ID}/check`]: () => json(200, { domain: FAILING }),
      }),
    );
    renderAppAt("/mailboxes/domains");
    const form = await screen.findByRole("form", { name: "Add a sending domain" });
    await userEvent.type(within(form).getByLabelText("Domain"), " outreach.example ");
    await userEvent.click(within(form).getByRole("button", { name: "Add and check" }));
    await userEvent.click(within(form).getByRole("button", { name: "Add brightside.com" }));
    await waitFor(() => {
      expect(network.sent(ADD).map((request) => request.body)).toEqual([
        { domain: "outreach.example" },
        { domain: "brightside.com" },
      ]);
    });
    await userEvent.click(screen.getByRole("button", { name: "Actions for trybrightside.co" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Check now" }));
    await waitFor(() => {
      expect(network.sent(`POST ${API}/v1/domains/${FAILING_ID}/check`)).toHaveLength(1);
    });
  });

  it("AC-F022-3 names the main domain, which is then blocked for cold campaigns", async () => {
    const network = installNetwork(
      routes({ [SAVE_SETTING]: () => json(200, setting("brightside.com", 1)) }),
    );
    renderAppAt("/mailboxes/domains");
    const main = await screen.findByRole("form", { name: "Main domain" });
    expect(screen.getByText(/so it is never used for cold campaigns/)).toBeTruthy();
    await userEvent.type(within(main).getByLabelText("Main domain"), "brightside.com");
    await userEvent.click(within(main).getByRole("button", { name: "Save main domain" }));
    await waitFor(() => {
      expect(network.sent(SAVE_SETTING)[0]?.body).toEqual({
        value: { mainDomain: "brightside.com" },
        version: 0,
      });
    });
    network.routes[SETTING] = () => json(200, setting("brightside.com", 1));
    network.routes[LIST] = () =>
      json(
        200,
        list({
          items: [domain({ domain: "brightside.com", main: true })],
          mainDomain: "brightside.com",
        }),
      );
    renderAppAt("/mailboxes/domains");
    expect(
      await screen.findByText(
        "Your main domain, brightside.com, is blocked for cold campaigns so your everyday email stays safe.",
      ),
    ).toBeTruthy();
    expect(await screen.findByText("Main domain: replies only")).toBeTruthy();
  });

  it("AC-F022-4 saves a Cloudflare token, then writes the missing record with it", async () => {
    const write = `POST ${API}/v1/domains/${FAILING_ID}/records`;
    const network = installNetwork(
      routes({
        [`PUT ${API}/v1/domains/cloudflare-token`]: () =>
          json(200, { connected: true, masked: "••••7f3a" }),
        [write]: () =>
          json(200, {
            domain: domain({ id: FAILING_ID }),
            outcomes: [{ record: "dmarc", result: "written" }],
          }),
      }),
    );
    renderAppAt("/mailboxes/domains");
    const form = await screen.findByRole("form", { name: "Cloudflare DNS" });
    await userEvent.type(
      within(form).getByLabelText("Cloudflare API token"),
      "fake-cloudflare-token",
    );
    await userEvent.click(within(form).getByRole("button", { name: "Test and save token" }));
    await waitFor(() => {
      expect(network.sent(`PUT ${API}/v1/domains/cloudflare-token`)[0]?.body).toEqual({
        token: "fake-cloudflare-token",
      });
    });
    network.routes[LIST] = () =>
      json(200, list({ cloudflare: { connected: true, masked: "••••7f3a" } }));
    renderAppAt("/mailboxes/domains");
    expect(await screen.findByText("A token is saved (••••7f3a).")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Write with Cloudflare" }));
    await waitFor(() => {
      expect(network.sent(write)[0]?.body).toEqual({ records: ["dmarc"] });
    });
  });

  it("CL-UI-04 shows loading, the empty state, and a problem when the domains cannot load", async () => {
    const network = installNetwork(
      routes({ [LIST]: () => json(200, list({ items: [], suggestions: [] })) }),
    );
    renderAppAt("/mailboxes/domains");
    expect(await screen.findByRole("heading", { name: "No sending domains yet" })).toBeTruthy();
    network.routes[LIST] = () => apiError(403, "auth.forbidden");
    renderAppAt("/mailboxes/domains");
    expect(
      await screen.findByText(/Only an owner or admin can change sending domains/),
    ).toBeTruthy();
  });
});
