// CR-127: attributes in the app. Settings: Attributes says what an attribute
// is with an example when there are none; an Owner or Admin adds one (the
// key suggested from the title), a member sees them without Add and sets
// their own under About you. On the company page a person sets the
// company's values and sees each person's; beside an inbox thread the
// contact's show too. CR-130: an Owner or Admin with no member attributes
// yet is offered to add one under About you, and the dialog keeps it about
// the team.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ACCOUNT_COMPANY,
  account,
  accountRoutes,
  attributeValuesOf,
  RAJ,
} from "./fixtures/account.ts";
import { companyRoutes } from "./fixtures/companies.ts";
import { API, installNetwork, json } from "./fixtures/fake-api.ts";
import {
  calendar,
  CREATE,
  currency,
  MINE,
  SAM,
  SAMS,
  SET_CALENDAR,
  SET_CURRENCY,
  SET_SAMS_CALENDAR,
  settingsRoutes,
  team,
  valueOf,
} from "./fixtures/attributes.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk, sdkActions, setSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });
if (!("scrollIntoView" in Element.prototype))
  Object.defineProperty(Element.prototype, "scrollIntoView", { value: () => undefined });

beforeEach(() => {
  resetSdk();
});

describe("Settings: Attributes", () => {
  it("CR-127 with none yet it says what an attribute is, with an example, and an admin adds one", async () => {
    const network = installNetwork({
      ...settingsRoutes([], ["settings.update", "resources.read"]),
      [CREATE]: () => json(201, currency),
    });
    renderAppAt("/settings/attributes");
    expect(await screen.findByText("No attributes yet")).toBeTruthy();
    expect(screen.getByText(/price_quote_currency, “Quote prices in this currency/)).toBeTruthy();
    await userEvent.click(
      (await screen.findAllByRole("button", { name: "Add an attribute" }))[0] as HTMLElement,
    );
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.type(
      dialog.getByRole("textbox", { name: "Title" }),
      "Preferred meeting length",
    );
    expect(dialog.getByRole<HTMLInputElement>("textbox", { name: "Key" }).value).toBe(
      "preferred_meeting_length",
    );
    await userEvent.type(
      dialog.getByRole("textbox", { name: "What it means to your agent" }),
      "Propose meetings of this many minutes.",
    );
    await userEvent.click(dialog.getByRole("button", { name: "Save attribute" }));
    expect(network.sent(CREATE)[0]?.body).toEqual({
      key: "preferred_meeting_length",
      title: "Preferred meeting length",
      description: "Propose meetings of this many minutes.",
      appliesTo: "company",
      valueType: "text",
      choices: null,
    });
  });

  it("CR-127 a member sees the attributes without Add or Edit, and sets their own", async () => {
    const network = installNetwork({
      ...settingsRoutes([currency, calendar], ["resources.read", "threads.label"]),
      [SET_CALENDAR]: () => json(200, valueOf(calendar, "https://cal.example/u1")),
    });
    renderAppAt("/settings/attributes");
    const companies = within(await screen.findByRole("region", { name: "Companies" }));
    expect(companies.getByText("price_quote_currency")).toBeTruthy();
    expect(companies.getByText("One of: EUR, USD")).toBeTruthy();
    expect(
      companies.getByText(
        "What it means to your agent: Quote prices in this currency. Only mention it if they ask about price.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add an attribute" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit Quote currency" })).toBeNull();
    const you = within(screen.getByRole("region", { name: "About you" }));
    await userEvent.click(you.getByRole("button", { name: "Set Calendar link" }));
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.type(dialog.getByRole("textbox", { name: "Value" }), "https://cal.example/u1");
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    expect(network.sent(SET_CALENDAR)[0]?.body).toEqual({ value: "https://cal.example/u1" });
  });
});

describe("Settings: Attributes, another member's values (CR-129)", () => {
  it("CR-129 an Owner or Admin picks someone on the team and sets their value", async () => {
    setSdk({ members: team() });
    const network = installNetwork({
      ...settingsRoutes([calendar], ["settings.update", "resources.read", "threads.label"]),
      [SAMS]: () =>
        json(200, { target: "member", entityId: SAM, items: [valueOf(calendar, null)] }),
      [SET_SAMS_CALENDAR]: () => json(200, valueOf(calendar, "https://cal.example/sam")),
    });
    renderAppAt("/settings/attributes");
    const who = await screen.findByRole("combobox", { name: "Whose values" });
    expect(screen.getByRole("region", { name: "About you" })).toBeTruthy();
    await userEvent.click(who);
    // You first, then the team; the signed-in person and an unnamed membership are not repeated.
    expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual([
      "You",
      "Sam Seller",
    ]);
    await userEvent.click(screen.getByRole("option", { name: "Sam Seller" }));
    const sams = within(await screen.findByRole("region", { name: "About Sam Seller" }));
    expect(
      sams.getByText("Reply drafts sent from mailboxes Sam Seller connected read these."),
    ).toBeTruthy();
    await userEvent.click(await sams.findByRole("button", { name: "Set Calendar link" }));
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.type(dialog.getByRole("textbox", { name: "Value" }), "https://cal.example/sam");
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    expect(network.sent(SET_SAMS_CALENDAR)[0]?.body).toEqual({ value: "https://cal.example/sam" });
    expect(network.sent(SET_CALENDAR)).toHaveLength(0);
  });

  it("CR-129 a member without settings.update sets only their own, with no one to pick", async () => {
    setSdk({ members: team() });
    installNetwork(settingsRoutes([calendar], ["resources.read", "threads.label"]));
    renderAppAt("/settings/attributes");
    const you = within(await screen.findByRole("region", { name: "About you" }));
    expect(await you.findByRole("button", { name: "Set Calendar link" })).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Whose values" })).toBeNull();
    expect(sdkActions.getUsers).not.toHaveBeenCalled();
  });
});

describe("Settings: Attributes, an admin with no member attributes yet (CR-130)", () => {
  it("CR-130 an Owner or Admin who picks a teammate is offered to add a member attribute, which works", async () => {
    setSdk({ members: team() });
    const network = installNetwork({
      ...settingsRoutes([currency], ["settings.update", "resources.read", "threads.label"]),
      [MINE]: () => json(200, { target: "member", entityId: "u1", items: [] }),
      [SAMS]: () => json(200, { target: "member", entityId: SAM, items: [] }),
      [CREATE]: () => json(201, calendar),
    });
    renderAppAt("/settings/attributes");
    const mine = within(await screen.findByRole("region", { name: "About you" }));
    expect(
      await mine.findByText(
        "Add one for your team, such as a calendar link or time zone, then set yours here.",
      ),
    ).toBeTruthy();
    await userEvent.click(await screen.findByRole("combobox", { name: "Whose values" }));
    await userEvent.click(await screen.findByRole("option", { name: "Sam Seller" }));
    const sams = within(await screen.findByRole("region", { name: "About Sam Seller" }));
    expect(await sams.findByText("No member attributes yet")).toBeTruthy();
    expect(
      sams.getByText(
        "Add one for your team, such as a calendar link or time zone, then set Sam Seller’s here.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/An Owner or Admin defines them/)).toBeNull();
    await userEvent.click(sams.getByRole("button", { name: "Add an attribute" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByRole("combobox", { name: "Kept about" }).textContent).toBe(
      "A member of your team",
    );
    await userEvent.type(dialog.getByRole("textbox", { name: "Title" }), "Calendar link");
    await userEvent.type(
      dialog.getByRole("textbox", { name: "What it means to your agent" }),
      "Offer this link when they want to meet.",
    );
    await userEvent.click(dialog.getByRole("button", { name: "Save attribute" }));
    expect(network.sent(CREATE)[0]?.body).toMatchObject({
      key: "calendar_link",
      appliesTo: "member",
    });
  });

  it("CR-130 a member with no member attributes yet is still told who defines them", async () => {
    installNetwork({
      ...settingsRoutes([currency], ["resources.read", "threads.label"]),
      [MINE]: () => json(200, { target: "member", entityId: "u1", items: [] }),
    });
    renderAppAt("/settings/attributes");
    const mine = within(await screen.findByRole("region", { name: "About you" }));
    expect(await mine.findByText(/An Owner or Admin defines them/)).toBeTruthy();
    expect(mine.queryByRole("button", { name: "Add an attribute" })).toBeNull();
  });
});

describe("attributes on the company page", () => {
  it("CR-127 a person sets the company's value from its choices, and sees each person's", async () => {
    const network = installNetwork(
      companyRoutes(
        accountRoutes({
          [`GET ${API}/v1/companies/${ACCOUNT_COMPANY}/account`]: () =>
            json(
              200,
              account({
                attributes: {
                  company: [],
                  contacts: [
                    {
                      contactId: RAJ,
                      values: [
                        valueOf(
                          {
                            ...currency,
                            title: "Holds the budget",
                            valueType: "yes_no",
                            choices: null,
                          },
                          true,
                        ),
                      ],
                    },
                  ],
                },
              }),
            ),
          [attributeValuesOf("company", ACCOUNT_COMPANY)]: () =>
            json(200, {
              target: "company",
              entityId: ACCOUNT_COMPANY,
              items: [valueOf(currency, null)],
            }),
          [SET_CURRENCY]: () => json(200, valueOf(currency, "EUR")),
        }),
      ),
    );
    renderAppAt(`/companies/${ACCOUNT_COMPANY}`);
    const about = within(
      (await screen.findByRole("heading", { name: "About this company" })).closest(
        "section",
      ) as HTMLElement,
    );
    expect(await about.findByText("Not set")).toBeTruthy();
    expect(screen.getByText("Holds the budget: Yes")).toBeTruthy();
    await userEvent.click(about.getByRole("button", { name: "Set Quote currency" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(
      dialog.getByText(/What it means to your agent: Quote prices in this currency/),
    ).toBeTruthy();
    await userEvent.click(dialog.getByRole("combobox", { name: "Value" }));
    await userEvent.click(await screen.findByRole("option", { name: "EUR" }));
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    expect(network.sent(SET_CURRENCY)[0]?.body).toEqual({ value: "EUR" });
  });
});
