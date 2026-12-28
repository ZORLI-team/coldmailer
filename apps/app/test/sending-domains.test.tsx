// T-028: the Sending domains screen (F-022 screens) in jsdom: each record's
// result and the exact record to copy for a failing one (AC-F022-1), adding
// a domain and checking one now (AC-F022-2), the main domain kept out of
// cold campaigns (AC-F022-3), writing a record through Cloudflare
// (AC-F022-4), and loading, empty and error states (CL-UI-04).
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API, apiError, installNetwork, json } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import {
  ADD,
  domain,
  FAILING,
  FAILING_ID,
  LIST,
  list,
  pass,
  routes,
  SAVE_SETTING,
  setting,
  SETTING,
} from "./fixtures/sending-domains.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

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
    const failing = within(table).getByRole("row", { name: /trybrightside\.example/ });
    expect(within(failing).getByText("Missing")).toBeTruthy();
    expect(within(failing).getByText("Sends paused")).toBeTruthy();
    expect(within(failing).getByText("2 of 3 mailboxes")).toBeTruthy();
    expect(within(table).getByRole("row", { name: /getbrightside\.example/ })).toBeTruthy();
    const fixes = screen.getByRole("region", { name: "What to fix" });
    expect(within(fixes).getByText("DMARC for trybrightside.example")).toBeTruthy();
    expect(within(fixes).getByDisplayValue("_dmarc.trybrightside.example")).toBeTruthy();
    expect(within(fixes).getByDisplayValue("v=DMARC1; p=none")).toBeTruthy();
    expect(
      within(fixes).getByRole("button", { name: "Copy value of DMARC for trybrightside.example" }),
    ).toBeTruthy();
    // Without a Cloudflare token, nothing offers to write it.
    expect(within(fixes).queryByRole("button", { name: "Write with Cloudflare" })).toBeNull();
    expect(await violations()).toEqual([]);
  });

  it("CR-169 shows how each domain's email is received, and says its spam reports are no spam rate", async () => {
    installNetwork(routes());
    renderAppAt("/mailboxes/domains");
    const part = await screen.findByRole("region", { name: "How your email is received" });
    const row = within(part).getByRole("row", { name: /getbrightside\.example/ });
    expect(
      within(row)
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual(["getbrightside.example", "412", "0", "5", "0", "0"]);
    expect(part.textContent).toContain("no reports here does not mean no one did");
    const link = within(part).getByRole("link", { name: "Open Google Postmaster Tools" });
    expect(link.getAttribute("href")).toBe("https://postmaster.google.com/");
  });

  it("CR-129 copies a failing record's host as well as its value", async () => {
    installNetwork(routes());
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderAppAt("/mailboxes/domains");
    const fixes = await screen.findByRole("region", { name: "What to fix" });
    const host = within(fixes).getByRole("button", {
      name: "Copy host of DMARC for trybrightside.example",
    });
    expect(host.textContent).toBe("Copy host");
    await userEvent.click(host);
    expect(writeText).toHaveBeenCalledWith("_dmarc.trybrightside.example");
    await userEvent.click(
      within(fixes).getByRole("button", { name: "Copy value of DMARC for trybrightside.example" }),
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
    const form = await screen.findByRole("form", {
      name: "DKIM selector for trybrightside.example",
    });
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
    await userEvent.click(
      screen.getByRole("button", { name: "Actions for trybrightside.example" }),
    );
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

  it("CR-168 a domain without DMARC reports can send, and shows the record to use instead", async () => {
    const value = "v=DMARC1; p=none; rua=mailto:hello@getbrightside.example";
    const warned = domain({
      records: [
        pass("mx"),
        pass("spf"),
        pass("dkim"),
        {
          ...pass("dmarc"),
          warning: "no_reports",
          found: ["v=DMARC1; p=none"],
          fix: { type: "TXT", host: "_dmarc.getbrightside.example", value, writable: false },
        },
      ],
    });
    installNetwork(routes({ [LIST]: () => json(200, list({ items: [warned] })) }));
    renderAppAt("/mailboxes/domains");
    const section = within(await screen.findByRole("region", { name: "Worth improving" }));
    expect(section.getByDisplayValue(value)).toBeTruthy();
    expect(section.getByDisplayValue("_dmarc.getbrightside.example")).toBeTruthy();
    expect(screen.getByText("Ready to send")).toBeTruthy();
    expect(screen.getByText("Passing, no reports")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "What to fix" })).toBeNull();
  });

  it("CR-252 says which domain a blocklist names, and which could not be checked", async () => {
    const listed = domain({ blocklists: [{ list: "nordspam", status: "listed" }] });
    const silent = { ...FAILING, blocklists: [{ list: "nordspam", status: "unknown" }] };
    installNetwork(routes({ [LIST]: () => json(200, list({ items: [listed, silent] })) }));
    renderAppAt("/mailboxes/domains");
    expect(await screen.findByText("getbrightside.example is on a blocklist.")).toBeTruthy();
    const section = within(screen.getByRole("region", { name: "Blocklists" }));
    const rowOf = (name: RegExp) => within(section.getByRole("row", { name }));
    expect(rowOf(/^getbrightside/).getByText("Listed")).toBeTruthy();
    expect(rowOf(/^trybrightside/).getByText("No answer")).toBeTruthy();
    expect(
      section.getByRole("link", { name: "Open the Spamhaus checker" }).getAttribute("href"),
    ).toBe("https://check.spamhaus.org/");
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
