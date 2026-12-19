// CR-141: site signals on the company screens in jsdom. The list shows
// the signals each company's latest research saw and filters by one seen
// or one not seen (the API is asked with `signal` and `withoutSignal`); a
// company shows each signal seen with the code it was found in and the
// page, and the ones not seen over the pages read.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { company, companyRoutes, COMPANY_ID, LIST, ONE } from "./fixtures/companies.ts";
import { API, installNetwork, json } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });
if (!("scrollIntoView" in Element.prototype))
  Object.defineProperty(Element.prototype, "scrollIntoView", { value: () => undefined });

beforeEach(() => {
  resetSdk();
});

const WITH_ADS = `GET ${API}/v1/companies?signal=google_ads`;
const WITH_ADS_NO_BOOKING = `GET ${API}/v1/companies?signal=google_ads&withoutSignal=online_booking`;
const QUOTE = `<script async src="https://www.googletagmanager.com/gtag/js?id=AW-123456789">`;

const LUMEN = company({
  id: "co_01JD0000000000000000000004",
  name: "Lumen Works",
  domain: "lumenworks.example",
  signals: [],
});
const COPPERLEAF = company({ signals: ["google_ads", "hiring_board"] });

function signal(code: string, overrides: Record<string, unknown> = {}) {
  return {
    code,
    label: code,
    present: false,
    quotable: true,
    quote: null,
    sourceUrl: null,
    pageTitle: null,
    pagesChecked: 3,
    rendered: false,
    observedAt: Date.UTC(2026, 11, 18),
    ...overrides,
  };
}

async function violations(): Promise<string[]> {
  const result = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

async function choose(combobox: string, option: string) {
  const picker = screen.getByRole("combobox", { name: combobox });
  picker.focus();
  await userEvent.keyboard("{Enter}");
  await userEvent.click(await screen.findByRole("option", { name: option }));
}

describe("site signals", () => {
  it("CR-141 the list shows each company's signals and filters by one seen and one not seen", async () => {
    const network = installNetwork(
      companyRoutes({
        [LIST]: () => json(200, { items: [COPPERLEAF, LUMEN], next: null }),
        [WITH_ADS]: () => json(200, { items: [COPPERLEAF], next: null }),
        [WITH_ADS_NO_BOOKING]: () => json(200, { items: [], next: null }),
      }),
    );
    renderAppAt("/companies");
    const table = await screen.findByRole("table", { name: /Companies in this workspace/ });
    const copperleaf = within(within(table).getByRole("row", { name: /Copperleaf Digital/ }));
    expect(copperleaf.getByText("Runs Google Ads")).toBeTruthy();
    expect(copperleaf.getByText("Hiring (links a job board)")).toBeTruthy();
    const lumen = within(within(table).getByRole("row", { name: /Lumen Works/ }));
    expect(lumen.getByText("None seen")).toBeTruthy();
    expect(await violations()).toEqual([]);

    await choose("Their site shows", "Runs Google Ads");
    await screen.findByRole("table", { name: /Companies in this workspace/ });
    expect(network.sent(WITH_ADS)).not.toHaveLength(0);
    expect(await screen.findByRole("link", { name: "Copperleaf Digital" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Lumen Works" })).toBeNull();

    await choose("Their site does not show", "No online booking seen");
    await screen.findByRole("heading", { name: "No companies match these signals" });
    expect(network.sent(WITH_ADS_NO_BOOKING)).not.toHaveLength(0);
  });

  it("CR-141 a company shows each signal seen with its code and page, and those not seen", async () => {
    const network = installNetwork(companyRoutes());
    const base = network.routes[ONE];
    network.routes[ONE] = async () => {
      const answer = typeof base === "function" ? await base() : base;
      const body = (await (answer as Response).json()) as Record<string, unknown>;
      return json(200, {
        ...body,
        siteSignals: [
          signal("google_ads", {
            label: "Runs Google Ads",
            present: true,
            quote: QUOTE,
            sourceUrl: "https://copperleafdigital.example/",
            pageTitle: "Copperleaf Digital",
          }),
          signal("online_booking", { label: "No online booking seen" }),
          signal("live_chat", { label: "No live chat seen" }),
        ],
      });
    };
    renderAppAt(`/companies/${COMPANY_ID}`);
    await screen.findByRole("heading", { level: 2, name: "Signals on their site" });
    expect(screen.getByText("Runs Google Ads")).toBeTruthy();
    expect(screen.getByText(QUOTE)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Copperleaf Digital" }).getAttribute("href")).toBe(
      "https://copperleafdigital.example/",
    );
    expect(
      screen.getByText("Not seen on the 3 pages read: No online booking seen, No live chat seen."),
    ).toBeTruthy();
    expect(await violations()).toEqual([]);
  });

  it("CR-141 a company research has not read yet says so", async () => {
    installNetwork(companyRoutes());
    renderAppAt(`/companies/${COMPANY_ID}`);
    expect(await screen.findByText("No research has read this company's pages yet.")).toBeTruthy();
  });
});
