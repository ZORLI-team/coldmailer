// CR-175: adding contacts to a running campaign from its Contacts tab, in
// jsdom: one person by hand (an import of one row, a refusal in words), the
// new people at researched companies and their first emails, and research
// for new companies. An archived campaign adds nobody. Passes axe.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CAMPAIGN, CAMPAIGN_ID, campaign, campaignRoutes } from "./fixtures/campaigns.ts";
import { API, installNetwork, json } from "./fixtures/fake-api.ts";
import {
  FIRST_EMAILS,
  NEW_PEOPLE,
  newPeople,
  personaResearch,
  RESEARCH,
} from "./fixtures/personas.ts";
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

const CONTACTS = `/campaigns/${CAMPAIGN_ID}?tab=contacts`;
const IMPORT = `POST ${API}/v1/imports`;
const PRIYA = {
  contactId: "ct_01JD0000000000000000000001",
  name: "Priya Shah",
  title: "Head of Finance",
  email: "priya@northwind.example",
  companyId: "co_01JD0000000000000000000001",
  companyName: "Northwind Studio",
  blocked: null,
  why: null,
};
const imported = (contactsAdded: number, skipped: Record<string, unknown>[] = []) => ({
  id: "cor_01JD0000000000000000000001",
  source: "csv",
  fileName: null,
  mapping: {},
  rows: 1,
  companiesAdded: 0,
  contactsAdded,
  skipped,
  importedBy: "user",
  importedAt: 0,
});

const section = async () => within(await screen.findByRole("region", { name: "Add contacts" }));

describe("adding contacts to a running campaign", () => {
  it("CR-175 writes first emails for new people at researched companies, and says who has no place", async () => {
    const full = { ...PRIYA, contactId: "ct_01JD0000000000000000000002", name: "Ana Lima" };
    const state = { written: false };
    const network = installNetwork(
      campaignRoutes({
        [NEW_PEOPLE]: () => json(200, newPeople([PRIYA, { ...full, blocked: "company_full" }])),
        [FIRST_EMAILS]: () => {
          state.written = true;
          return json(202, { ...newPeople([PRIYA]), requested: [PRIYA.contactId] });
        },
      }),
    );
    renderAppAt(CONTACTS);
    const add = await section();
    await add.findByText("Priya Shah");
    add.getByText("Not added: Northwind Studio already has 3 people, the most for one company.");
    expect(add.getByRole("link", { name: "See first emails in Review" }).getAttribute("href")).toBe(
      "/review",
    );
    expect(await violations()).toEqual([]);
    await userEvent.click(add.getByRole("button", { name: "Write 1 first email" }));
    await add.findByText("Writing 1 first email. Each moves to Review when it is ready.");
    expect(network.sent(FIRST_EMAILS)[0]?.body).toEqual({ contactIds: [PRIYA.contactId] });
    expect(add.queryByRole("button", { name: /^Write/ })).toBeNull();
    expect(state.written).toBe(true);
  });

  it("CR-222 says whose email is being written, and why an agent would not write one", async () => {
    const ana = { ...PRIYA, contactId: "ct_01JD0000000000000000000002", name: "Ana Lima" };
    installNetwork(
      campaignRoutes({
        [NEW_PEOPLE]: () =>
          json(
            200,
            newPeople([
              { ...PRIYA, blocked: "writing" },
              { ...ana, blocked: "skipped", why: "She left in May." },
            ]),
          ),
      }),
    );
    renderAppAt(CONTACTS);
    const add = await section();
    await add.findByText("First email being written");
    add.getByText("Writing 1 first email. Each moves to Review when it is ready.");
    add.getByText("Not written: your agents chose not to. They said: She left in May.");
    expect(add.queryByRole("button", { name: /^Write/ })).toBeNull();
  });

  it("CR-256 says why someone in another role is not written to, and how to change that", async () => {
    const sam = { ...PRIYA, name: "Sam Seller", title: "Sales Rep", blocked: "other_role" };
    const ana = { ...sam, contactId: "ct_01JD0000000000000000000002", name: "Ana", title: null };
    installNetwork(campaignRoutes({ [NEW_PEOPLE]: () => json(200, newPeople([sam, ana])) }));
    renderAppAt(CONTACTS);
    const add = await section();
    await add.findByText(/does not look for the job title Sales Rep\. To write to them, change/);
    add.getByText(/^Not written: their job title is not known/);
    expect(add.queryByRole("button", { name: /^Write/ })).toBeNull();
  });

  it("CR-175 adds one person as an import of one row, then lists them", async () => {
    const state = { added: false };
    const network = installNetwork(
      campaignRoutes({
        [NEW_PEOPLE]: () => json(200, newPeople(state.added ? [PRIYA] : [])),
        [IMPORT]: () => {
          state.added = true;
          return json(201, imported(1));
        },
      }),
    );
    renderAppAt(CONTACTS);
    const add = await section();
    expect(add.getByRole("link", { name: "Import a CSV" }).getAttribute("href")).toBe(
      "/companies/import",
    );
    await userEvent.click(add.getByRole("button", { name: "Add a person" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Add a person" }));
    await userEvent.type(dialog.getByLabelText("Name"), 'Priya "Pri" Shah');
    await userEvent.type(dialog.getByLabelText("Email"), "priya@northwind.example");
    await userEvent.type(dialog.getByLabelText("Job title"), "Head of Finance, UK");
    expect(await violations()).toEqual([]);
    await userEvent.click(dialog.getByRole("button", { name: "Add person" }));
    await add.findByText("Priya Shah");
    expect(network.sent(IMPORT)[0]?.body).toEqual({
      source: "csv",
      csv: 'name,email,title\n"Priya ""Pri"" Shah","priya@northwind.example","Head of Finance, UK"',
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("CR-175 says why a person was not added, and keeps what was typed", async () => {
    installNetwork(
      campaignRoutes({
        [IMPORT]: () =>
          json(
            201,
            imported(0, [{ row: 2, part: "contact", reason: "already_in_workspace", value: null }]),
          ),
      }),
    );
    renderAppAt(CONTACTS);
    await userEvent.click((await section()).getByRole("button", { name: "Add a person" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Add a person" }));
    await userEvent.type(dialog.getByLabelText("Name"), "Priya Shah");
    await userEvent.type(dialog.getByLabelText("Email"), "priya@northwind.example");
    await userEvent.click(dialog.getByRole("button", { name: "Add person" }));
    await dialog.findByText("This person was not added");
    dialog.getByText("Already in this workspace");
    expect(dialog.getByLabelText<HTMLInputElement>("Name").value).toBe("Priya Shah");
  });

  it("CR-175 offers research while companies are new to the persona, and nothing when archived", async () => {
    installNetwork(
      campaignRoutes({ [RESEARCH]: () => json(200, personaResearch({ waiting: 2 })) }),
    );
    const first = renderAppAt(CONTACTS);
    const add = await section();
    await add.findByRole("button", { name: "Research 2 companies" });
    first.unmount();
    installNetwork(
      campaignRoutes({
        [CAMPAIGN]: () => json(200, campaign({ status: "archived", archivedAt: 1 })),
      }),
    );
    renderAppAt(CONTACTS);
    await screen.findByRole("heading", { name: "Enrolled contacts" });
    await waitFor(() => {
      expect(screen.queryByRole("region", { name: "Add contacts" })).toBeNull();
    });
  });
});
