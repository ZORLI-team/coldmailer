// T-079: "Find companies" on the import screen (CR-071) in jsdom. It searches
// only a discovery provider the workspace turned on with its own key, marks
// the suggestions the workspace already has, and imports the picked ones
// from discovery (AC-F036-3). Nothing outside is called.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  companyRoutes,
  DISCOVERY,
  exa,
  PREVIEW,
  preview,
  RUN,
  SEARCH,
} from "./fixtures/companies.ts";
import { apiError, installNetwork, json } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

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

describe("Find companies on the import screen", () => {
  it("AC-F036-3 with no discovery provider on, it says how to turn one on and searches nothing", async () => {
    const network = installNetwork(companyRoutes());
    renderAppAt("/companies/import");
    const panel = await screen.findByRole("region", { name: "Find companies" });
    await within(panel).findByText("No discovery provider is on");
    expect(
      within(panel).getByRole("link", { name: "Open discovery settings" }).getAttribute("href"),
    ).toBe("/settings/discovery");
    expect(within(panel).queryByRole("button", { name: /^Search/ })).toBeNull();
    expect(network.sent(SEARCH)).toEqual([]);
  });

  it("AC-F036-3 searches Exa, marks companies already in the workspace and imports the picked ones from discovery", async () => {
    const domains = "paperplane.example\norbitalpr.example";
    const network = installNetwork(
      companyRoutes({
        [DISCOVERY]: () =>
          json(200, { items: [exa({ enabled: true, key: "••••a1b2", ready: true })] }),
        [SEARCH]: () =>
          json(200, {
            items: [
              {
                name: "Paperplane Agency",
                domain: "paperplane.example",
                url: "https://paperplane.example",
                inWorkspace: false,
              },
              {
                name: "Copperleaf Digital",
                domain: "copperleafdigital.example",
                url: "https://copperleafdigital.example",
                inWorkspace: true,
              },
              {
                name: null,
                domain: "orbitalpr.example",
                url: "https://orbitalpr.example",
                inWorkspace: false,
              },
            ],
          }),
        [PREVIEW]: () =>
          json(
            200,
            preview({ columns: [], mapping: {}, rows: 2, companies: 2, contacts: 0, skipped: [] }),
          ),
      }),
    );
    renderAppAt("/companies/import");
    const panel = await screen.findByRole("region", { name: "Find companies" });
    await userEvent.type(
      await within(panel).findByLabelText("Companies like"),
      "Marketing agencies that bill monthly retainers",
    );
    await userEvent.click(within(panel).getByRole("button", { name: "Search Exa" }));
    await within(panel).findByText("3 suggestions");
    expect(network.sent(SEARCH)[0]?.body).toEqual({
      query: "Marketing agencies that bill monthly retainers",
    });
    const known = within(panel).getByRole("checkbox", {
      name: "Copperleaf Digital, copperleafdigital.example",
    });
    expect(known.hasAttribute("disabled")).toBe(true);
    expect(within(panel).getByText("Already in this workspace")).toBeTruthy();
    expect(await violations()).toEqual([]);
    await userEvent.click(within(panel).getByRole("button", { name: "Check 2 picked companies" }));
    await waitFor(() => {
      expect(network.sent(PREVIEW)[0]?.body).toEqual({ source: "discovery", domains });
    });
    await userEvent.click(await screen.findByRole("button", { name: "Import 2 companies" }));
    await screen.findByText("Import finished");
    expect(network.sent(RUN)[0]?.body).toEqual({ source: "discovery", domains });
  });

  it("CL-UI-03 a search the provider refused says what happened", async () => {
    installNetwork(
      companyRoutes({
        [DISCOVERY]: () =>
          json(200, { items: [exa({ enabled: true, key: "••••a1b2", ready: true })] }),
        [SEARCH]: () =>
          apiError(
            409,
            "discovery.not_enabled",
            {},
            "This discovery provider is off for the workspace.",
          ),
      }),
    );
    renderAppAt("/companies/import");
    const panel = await screen.findByRole("region", { name: "Find companies" });
    await userEvent.type(await within(panel).findByLabelText("Companies like"), "agencies");
    await userEvent.click(within(panel).getByRole("button", { name: "Search Exa" }));
    expect(
      await within(panel).findByText(
        "This provider is turned off for the workspace. An admin can turn it on in Settings.",
      ),
    ).toBeTruthy();
  });
});
