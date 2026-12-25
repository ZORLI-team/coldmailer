// CR-195: Find companies in jsdom: a country, a kind of business found by
// what people call it and a region lead to companies; the ones already here
// cannot be picked; the picked ones are imported with what is known of them,
// over several pages; and an instance with no list says so.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { companyRoutes, LIST, RUN } from "./fixtures/companies.ts";
import { API, apiError, installNetwork, json, type Routes } from "./fixtures/fake-api.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);
if (!("scrollIntoView" in Element.prototype))
  Object.defineProperty(Element.prototype, "scrollIntoView", { value: () => undefined });

const DIRECTORY = `GET ${API}/v1/company-directory`;
const COUNTRY = `${DIRECTORY}/US`;
const SEARCH = `${COUNTRY}/companies?kind=dental_clinic`;

const found = (name: string, extra: Record<string, unknown> = {}) => ({
  domain: `${name.toLowerCase().replace(" ", "")}.example`,
  name,
  industry: "Dental clinic",
  location: "Albany, NY, United States",
  places: 1,
  size: null,
  inWorkspace: false,
  ...extra,
});

function routes(extra: Routes = {}): Routes {
  return companyRoutes({
    [DIRECTORY]: () =>
      json(200, {
        ready: true,
        release: "2026-12-16.0",
        attribution: "Test data",
        sizes: ["1-10", "11-50"],
        countries: [
          { code: "US", companies: 5 },
          { code: "GB", companies: 2 },
        ],
      }),
    [COUNTRY]: () =>
      json(200, {
        country: "US",
        companies: 5,
        regions: [
          { code: "NY", name: "New York", companies: 3, towns: ["New York", "Buffalo"] },
          { code: "07", name: null, companies: 1, towns: ["Lakeside"] },
        ],
        kinds: [
          { key: "dental_clinic", label: "Dental clinic", keywords: ["dentist"], companies: 4 },
          { key: "roofing", label: "Roofing", keywords: ["roofer"], companies: 1 },
        ],
      }),
    [SEARCH]: () =>
      json(200, {
        items: [found("Kiln Dental", { places: 2 }), found("Pine Dental", { inWorkspace: true })],
        next: "0.50",
        nextCursor: "0.50",
      }),
    [`${SEARCH}&cursor=0.50`]: () =>
      json(200, { items: [found("Lumen Dental")], next: null, nextCursor: null }),
    ...extra,
  });
}

async function choose(field: string, typed: string, option: RegExp) {
  await userEvent.click(await screen.findByRole("combobox", { name: field }));
  await userEvent.keyboard(typed);
  await userEvent.click(await screen.findByRole("option", { name: option }));
}

async function searchDentists() {
  await choose("Country", "united", /United States/);
  await waitFor(() => {
    expect(screen.getByRole("combobox", { name: "Kind of business" })).toHaveProperty(
      "disabled",
      false,
    );
  });
  await choose("Kind of business", "dentist", /Dental clinic/);
}

const search = () => userEvent.click(screen.getByRole("button", { name: "Search the list" }));

beforeEach(() => {
  resetSdk();
});

describe("Find companies", () => {
  it("CR-195 finds companies by what people call them and adds the picked ones, over two pages", async () => {
    const network = installNetwork(routes());
    renderAppAt("/companies");
    await userEvent.click(await screen.findByRole("link", { name: "Find companies" }));
    await screen.findByRole("heading", { level: 1, name: "Find companies" });
    expect(currentPath()).toBe("/companies/find");
    await searchDentists();
    await search();
    const table = await screen.findByRole("table", { name: /Companies found/ });
    const pine = within(within(table).getByRole("row", { name: /Pine Dental/ }));
    expect(pine.getByText("Already in your companies")).toBeTruthy();
    expect(pine.getByRole("checkbox")).toHaveProperty("disabled", true);
    expect(within(table).getByText("2 places")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add companies" })).toHaveProperty("disabled", true);

    await userEvent.click(screen.getByRole("checkbox", { name: "Choose Kiln Dental" }));
    await userEvent.click(screen.getByRole("button", { name: "Show more" }));
    await userEvent.click(await screen.findByRole("checkbox", { name: "Choose Lumen Dental" }));
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
    const result = await axe.run(document.body, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
      rules: { "color-contrast": { enabled: false } },
    });
    expect(result.violations.map(({ id }) => id)).toEqual([]);

    network.routes[RUN] = () =>
      json(201, {
        ...{ id: "cor_01JD0000000000000000000009", source: "discovery", fileName: null },
        ...{ mapping: null, rows: 2, companiesAdded: 2, contactsAdded: 0, skipped: [] },
        ...{ importedBy: "u1", importedAt: 0 },
      });
    await userEvent.click(screen.getByRole("button", { name: "Add 2 companies" }));
    await screen.findByText("2 companies added.");
    const sent = network.requests.find((request) => `${request.method} ${request.url}` === RUN);
    expect(sent?.body).toEqual({
      source: "discovery",
      companies: ["Kiln Dental", "Lumen Dental"].map((name) => {
        const { domain, industry, location } = found(name);
        return { domain, name, industry, location };
      }),
    });
    expect(screen.getAllByText("Already in your companies")).toHaveLength(3);
  });

  it("CR-195 CR-198 narrows by region, shown with its towns, town and company size; all that are new are picked at once", async () => {
    const network = installNetwork(
      routes({
        [`${SEARCH}&region=NY&town=Albany&size=11-50`]: () =>
          json(200, {
            items: [found("Kiln Dental", { size: "11-50" }), found("Lumen Dental")],
            next: null,
            nextCursor: null,
          }),
      }),
    );
    renderAppAt("/companies/find");
    await searchDentists();
    await choose("Region", "lakeside", /07: Lakeside/);
    await choose("Region", "buffalo", /New York/);
    await userEvent.type(screen.getByRole("textbox", { name: "Town" }), " Albany ");
    await choose("Company size", "11-50", /11-50 people/);
    await search();
    await userEvent.click(await screen.findByRole("checkbox", { name: "Choose all that are new" }));
    expect(screen.getByRole("button", { name: "Add 2 companies" })).toBeTruthy();
    network.routes[RUN] = () => apiError(403, "auth.forbidden");
    await userEvent.click(screen.getByRole("button", { name: "Add 2 companies" }));
    expect(await screen.findByText(/Your role cannot add or change companies/)).toBeTruthy();
  });

  it("CR-195 goes past an empty page of a long search by itself, and says when nothing is found", async () => {
    installNetwork(
      routes({
        [SEARCH]: () => json(200, { items: [], next: "0.50", nextCursor: "0.50" }),
        [`${SEARCH}&cursor=0.50`]: () => json(200, { items: [], next: null, nextCursor: null }),
      }),
    );
    renderAppAt("/companies/find");
    await searchDentists();
    await search();
    expect(await screen.findByRole("heading", { name: "Nothing found" })).toBeTruthy();
  });

  it("CR-195 without a company list it says so and leads to the import", async () => {
    installNetwork(
      routes({
        [LIST]: () => json(200, { items: [], next: null, nextCursor: null }),
        [DIRECTORY]: () =>
          json(200, {
            ready: false,
            release: null,
            attribution: null,
            sizes: [],
            countries: [],
          }),
      }),
    );
    renderAppAt("/companies/find");
    expect(await screen.findByText("No company list is loaded yet.")).toBeTruthy();
    const link = screen.getByRole("link", { name: "Import companies" });
    expect(link.getAttribute("href")).toBe("/companies/import");
  });
});
