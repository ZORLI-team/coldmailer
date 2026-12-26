// T-047: the company screens (F-036 screens: Companies, Companies: import)
// in jsdom: Companies in the navigation opens the list (AC-F015-5) with
// loading, empty and error states (CL-UI-04). A CSV import shows the
// guessed column mapping and what will be skipped with reasons before
// anything is saved, and sends the mapping the person chose (AC-F036-1).
// a domain list imports the same way.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { pickTimeZone } from "./fixtures/time-zone.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  company,
  companyRoutes,
  CSV,
  LIST,
  NEXT,
  ONE,
  NEXT_CURSOR,
  preview,
  PREVIEW,
  RUN,
} from "./fixtures/companies.ts";
import { API, apiError, installNetwork, json } from "./fixtures/fake-api.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });
if (!("scrollIntoView" in Element.prototype))
  Object.defineProperty(Element.prototype, "scrollIntoView", { value: () => undefined });

const ACCESS = `GET ${API}/v1/auth/access`;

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

function fileInput(): HTMLInputElement {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  expect(input).not.toBeNull();
  return input as HTMLInputElement;
}

describe("the companies list", () => {
  it("AC-F015-5 Companies opens the workspace's companies, each with its domain, size, status, people and source", async () => {
    installNetwork(
      companyRoutes({
        [LIST]: () =>
          json(200, {
            items: [
              company(),
              company({
                id: "co_01JD0000000000000000000003",
                name: null,
                domain: "kilnandco.example",
                employees: null,
                source: "domains",
                people: 0,
              }),
            ],
            next: NEXT_CURSOR,
            nextCursor: NEXT_CURSOR,
          }),
        [NEXT]: () =>
          json(200, {
            items: [
              company({ id: NEXT_CURSOR, name: "Lumen Works", domain: "lumenworks.example" }),
            ],
            next: null,
            nextCursor: null,
          }),
      }),
    );
    renderAppAt("/inbox");
    const nav = within(await screen.findByRole("navigation", { name: "Main" }));
    await userEvent.click(nav.getByRole("link", { name: "Companies" }));
    await screen.findByRole("heading", { level: 1, name: "Companies" });
    expect(currentPath()).toBe("/companies");
    const table = await screen.findByRole("table", { name: /Companies in this workspace/ });
    const copperleaf = within(within(table).getByRole("row", { name: /Copperleaf Digital/ }));
    expect(copperleaf.getByText("copperleafdigital.example, about 40 people")).toBeTruthy();
    expect(copperleaf.getByText("Not researched")).toBeTruthy();
    expect(copperleaf.getByText("CSV import")).toBeTruthy();
    const kiln = within(within(table).getByRole("row", { name: /kilnandco\.example/ }));
    expect(kiln.getByText("Domain list")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Show more companies" }));
    await within(table).findByText("Lumen Works");
    expect(screen.queryByRole("button", { name: "Show more companies" })).toBeNull();
    expect(await violations()).toEqual([]);
  });

  it("CL-UI-04 shows an empty state that leads to the import, and the API's problem", async () => {
    const network = installNetwork(
      companyRoutes({ [LIST]: () => json(200, { items: [], next: null, nextCursor: null }) }),
    );
    renderAppAt("/companies");
    await screen.findByRole("heading", { name: "No companies yet" });
    const links = screen.getAllByRole("link", { name: "Import companies" });
    expect(links.map((link) => link.getAttribute("href"))).toContain("/companies/import");
    network.routes[LIST] = () => apiError(403, "auth.forbidden");
    renderAppAt("/companies");
    expect(await screen.findAllByText(/Your role cannot add or change companies/)).not.toHaveLength(
      0,
    );
  });
});

describe("a company", () => {
  it("AC-F036-1 a company shows what its import named and the people known there", async () => {
    const network = installNetwork(companyRoutes());
    renderAppAt("/companies");
    await userEvent.click(await screen.findByRole("link", { name: "Copperleaf Digital" }));
    await screen.findByRole("heading", { level: 1, name: "Copperleaf Digital" });
    expect(screen.getByText("copperleafdigital.example, about 40 people, London")).toBeTruthy();
    const people = within(screen.getByRole("table", { name: /People known at this company/ }));
    const priya = within(people.getByRole("row", { name: /Priya Raman/ }));
    expect(priya.getByText("Head of Finance")).toBeTruthy();
    expect(priya.getByRole("link", { name: "priya@copperleafdigital.example" })).toBeTruthy();
    expect(priya.getByText(/^London, United Kingdom/)).toBeTruthy();
    const james = within(people.getByRole("row", { name: /James Holt/ }));
    expect(james.getByText("Address needed")).toBeTruthy();
    expect(
      james.getByRole("link", { name: /Found on copperleafdigital.example\/team/ }),
    ).toBeTruthy();
    expect(
      james.getByText("The site shows a shared inbox, info@copperleafdigital.example"),
    ).toBeTruthy();
    expect(james.queryByRole("button", { name: /^Use it/ })).toBeNull();
    expect(await violations()).toEqual([]);
    network.routes[ONE] = () => apiError(404, "company.not_found");
    renderAppAt("/companies/co_01JD0000000000000000000001");
    expect(await screen.findAllByText(/This company is not in this workspace/)).not.toHaveLength(0);
  });
});

describe("importing companies", () => {
  it("CR-163 a person's title and time zone are changed, sending only what changed", async () => {
    const PERSON = `PATCH ${API}/v1/contacts/ct_01JD0000000000000000000002`;
    const network = installNetwork(
      companyRoutes({
        [ACCESS]: () =>
          json(200, {
            access: { role: "member", isOwner: false, permissions: ["campaigns.launch"] },
          }),
        [PERSON]: () => apiError(409, "contacts.address_taken"),
      }),
    );
    renderAppAt("/companies/co_01JD0000000000000000000001");
    await userEvent.click(await screen.findByRole("button", { name: "Edit James Holt" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Edit this person" }));
    const save = dialog.getByRole<HTMLButtonElement>("button", { name: "Save changes" });
    expect(save.disabled).toBe(true);
    await userEvent.type(
      dialog.getByRole("textbox", { name: "Email" }),
      "james@copperleaf.example",
    );
    await pickTimeZone(
      dialog.getByRole("combobox", { name: "Time zone" }),
      "united kingdom",
      "London",
    );
    expect(await violations()).toEqual([]);
    await userEvent.click(save);
    await dialog.findByText("Someone else here already has that address.");
    network.routes[PERSON] = () =>
      json(200, {
        contact: { name: "James Holt", email: "james@copperleaf.example" },
        email: null,
      });
    await userEvent.click(save);
    await screen.findByText("James Holt is saved.");
    expect(network.sent(PERSON)[1]?.body).toEqual({
      email: "james@copperleaf.example",
      timeZone: "Europe/London",
    });
    expect(network.sent(ONE).length).toBeGreaterThan(1);
  });

  it("CR-163 a person who may not change people sees no Edit", async () => {
    installNetwork(
      companyRoutes({
        [ACCESS]: () => json(200, { access: { role: "member", isOwner: false, permissions: [] } }),
      }),
    );
    renderAppAt("/companies/co_01JD0000000000000000000001");
    await screen.findByText("James Holt");
    expect(screen.queryByRole("button", { name: /^Edit/ })).toBeNull();
  });

  it("AC-F036-1 a CSV shows the guessed mapping and what will be skipped with reasons, then imports with the mapping chosen", async () => {
    const network = installNetwork(companyRoutes());
    renderAppAt("/companies/import");
    await screen.findByRole("heading", { level: 1, name: "Import companies" });
    await userEvent.upload(fileInput(), new File([CSV], "agencies.csv", { type: "text/csv" }));
    const summary = within(
      await screen.findByRole("region", { name: "What the import adds and skips" }),
    );
    expect(summary.getByText("1 new companies")).toBeTruthy();
    expect(summary.getByText("1 skipped")).toBeTruthy();
    const skipped = within(summary.getByRole("table", { name: "Rows that were skipped, and why" }));
    expect(skipped.getByText("The domain is not a public web address")).toBeTruthy();
    expect(network.sent(PREVIEW)[0]?.body).toEqual({
      source: "csv",
      csv: CSV,
      fileName: "agencies.csv",
    });
    expect(network.sent(RUN)).toEqual([]);

    const mapping = within(screen.getByRole("group", { name: "Match the columns" }));
    const domain = mapping.getByRole("combobox", { name: "Domain or website" });
    expect(domain.textContent).toContain("Website");
    network.routes[PREVIEW] = () => json(200, preview({ mapping: { domain: 1, email: 2 } }));
    await userEvent.click(mapping.getByRole("combobox", { name: "Company name" }));
    await userEvent.click(await screen.findByRole("option", { name: "Not imported" }));
    await waitFor(() => {
      expect(network.sent(PREVIEW)).toHaveLength(2);
    });
    expect(network.sent(PREVIEW)[1]?.body).toMatchObject({
      mapping: { domain: 1, email: 2, time_zone: 3 },
    });
    expect(await violations()).toEqual([]);

    await userEvent.click(screen.getByRole("button", { name: "Import 1 company" }));
    await screen.findByText("Import finished.");
    expect(network.sent(RUN)[0]?.body).toMatchObject({
      source: "csv",
      fileName: "agencies.csv",
      mapping: { domain: 1, email: 2 },
    });
    expect(
      screen.getByText("1 company and 1 person were added and are ready for research."),
    ).toBeTruthy();
    await userEvent.click(screen.getByRole("link", { name: "View companies" }));
    await screen.findByRole("heading", { level: 1, name: "Companies" });
  });

  it("AC-F036-1 a pasted domain list is checked, then imported", async () => {
    const network = installNetwork(
      companyRoutes({
        [PREVIEW]: () =>
          json(
            200,
            preview({
              columns: [],
              mapping: {},
              rows: 3,
              companies: 2,
              contacts: 0,
              skipped: [{ row: 3, part: "company", reason: "duplicate_in_file" }],
            }),
          ),
      }),
    );
    renderAppAt("/companies/import");
    await userEvent.click(await screen.findByRole("radio", { name: "List of domains" }));
    expect(screen.getByRole("button", { name: "Check the list" }).hasAttribute("disabled")).toBe(
      true,
    );
    await userEvent.type(
      screen.getByLabelText("Domains or websites"),
      "kilnandco.example{enter}lumenworks.example",
    );
    await userEvent.click(screen.getByRole("button", { name: "Check the list" }));
    await screen.findByText("Already earlier in this file");
    expect(screen.queryByRole("group", { name: "Match the columns" })).toBeNull();
    expect(network.sent(PREVIEW)[0]?.body).toEqual({
      source: "domains",
      domains: "kilnandco.example\nlumenworks.example",
    });
    await userEvent.click(screen.getByRole("button", { name: "Import 2 companies" }));
    await screen.findByText("Import finished.");
    expect(network.sent(RUN)[0]?.body).toEqual({
      source: "domains",
      domains: "kilnandco.example\nlumenworks.example",
    });
  });

  it("CL-UI-03 a file the API cannot read says what happened and how to fix it", async () => {
    installNetwork(companyRoutes({ [PREVIEW]: () => apiError(422, "import.csv_unreadable") }));
    renderAppAt("/companies/import");
    await screen.findByRole("heading", { level: 1, name: "Import companies" });
    await userEvent.upload(
      fileInput(),
      new File(['Domain\n"open'], "broken.csv", { type: "text/csv" }),
    );
    await screen.findByText(/This file is not a CSV we can read/);
  });
});
