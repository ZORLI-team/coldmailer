// CR-257: a company's page lists the people research named and did not save,
// with why; nothing is said when there is nobody.
import { screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { company, COMPANY_ID, companyRoutes, ONE } from "./fixtures/companies.ts";
import { installNetwork, json } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

const open = (peopleNotSaved: unknown[]) => {
  const one = { ...company({ peopleNotSaved }), people: [], siteSignals: [], meeting: null };
  installNetwork(companyRoutes({ [ONE]: () => json(200, one) }));
  renderAppAt(`/companies/${COMPANY_ID}`);
};

it("CR-257 names who was not saved, with their title and why", async () => {
  const page = "https://copperleafdigital.example/blog";
  open([
    { name: "Dana Whitfield", title: null, page, reason: "company_full" },
    { name: "Tom Becker", title: "Sales Rep", page, reason: "other_role" },
  ]);
  const list = within(await screen.findByRole("region", { name: "Named by research, not saved" }));
  list.getByText("Dana Whitfield: 3 people are here already, the most research adds.");
  list.getByText("Tom Becker, Sales Rep: the persona does not look for their job title.");
});

it("CR-257 says nothing when everyone was saved", async () => {
  open([]);
  await screen.findByRole("heading", { name: "People here" });
  expect(screen.queryByRole("region", { name: "Named by research, not saved" })).toBeNull();
});
