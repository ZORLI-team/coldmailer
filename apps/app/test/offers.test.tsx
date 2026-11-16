// T-043: the offer screens (F-033 screens: Offer editor) in jsdom: the list
// with its empty and error states (CL-UI-04); describing an offer from the
// agent's draft of the product page, then saving it (AC-F033-2); editing
// into a new version and reading an earlier one (AC-F033-1); the approved
// answers (AC-F033-3); and Personas opening the offers until personas are
// built (AC-F015-5).
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, installNetwork, json } from "./fixtures/fake-api.ts";
import {
  ADD_ANSWER,
  CREATE,
  DRAFT,
  LIST,
  offer,
  OFFER_ID,
  offerRoutes,
  QUESTION,
  REMOVE_ANSWER,
  SAVE,
} from "./fixtures/offers.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });

beforeEach(() => {
  resetSdk();
});

async function violations(): Promise<string[]> {
  const result = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

async function editor() {
  return within(await screen.findByRole("form", { name: "Offer" }));
}

const DRAFTED = {
  offer: {
    name: "InvoiceBot",
    oneLiner: "InvoiceBot sends payment reminders and stops them when an invoice is paid.",
    productUrl: "https://invoicebot.example/",
    valueProps: ["Stops reminders the moment a client pays", "Works with QuickBooks Online"],
    proofPoints: [],
    pricing: { text: null, published: false },
  },
  page: { url: "https://invoicebot.example/", title: "InvoiceBot: payment reminders" },
};

describe("the offers list", () => {
  it("AC-F015-5 Personas opens the offers, which list each one's version and whether reply drafts use it", async () => {
    installNetwork(offerRoutes());
    renderAppAt("/inbox");
    const nav = within(await screen.findByRole("navigation", { name: "Main" }));
    await userEvent.click(nav.getByRole("link", { name: "Personas" }));
    await screen.findByRole("heading", { level: 1, name: "Offers" });
    expect(currentPath()).toBe("/offers");
    expect(nav.getByRole("link", { name: "Personas" }).getAttribute("aria-current")).toBe("page");
    const table = await screen.findByRole("table", {
      name: "Offers, their current versions and which one reply drafts use",
    });
    const row = within(table).getByRole("row", { name: /InvoiceBot/ });
    expect(within(row).getByText("Version 2")).toBeTruthy();
    expect(within(row).getByText("Used for reply drafts")).toBeTruthy();
    expect(await violations()).toEqual([]);
  });

  it("CL-UI-04 shows the empty state, and a problem the API reports", async () => {
    const network = installNetwork(
      offerRoutes({ [LIST]: () => json(200, { items: [], next: null }) }),
    );
    renderAppAt("/offers");
    expect(await screen.findByRole("heading", { name: "No offer yet" })).toBeTruthy();
    network.routes[LIST] = () => apiError(403, "auth.forbidden");
    renderAppAt("/offers");
    expect(
      await screen.findByText("Your role cannot change offers. Ask a workspace admin."),
    ).toBeTruthy();
  });
});

describe("describing an offer", () => {
  it("AC-F033-2 the agent drafts the offer from the product page into the form; the person saves it", async () => {
    const network = installNetwork(
      offerRoutes({
        [DRAFT]: () => json(200, DRAFTED),
        [CREATE]: () => json(201, offer({ version: 1, contentVersion: 1, answers: [] })),
      }),
    );
    renderAppAt("/offers/new");
    const agent = within(await screen.findByRole("form", { name: "Draft from your product page" }));
    await userEvent.type(agent.getByLabelText("Page to read"), "invoicebot.example");
    await userEvent.click(agent.getByRole("button", { name: "Draft from this page" }));
    expect(agent.getByText(/Use an address that starts with https:\/\//)).toBeTruthy();
    expect(network.sent(DRAFT)).toHaveLength(0);
    await userEvent.clear(agent.getByLabelText("Page to read"));
    await userEvent.type(agent.getByLabelText("Page to read"), "https://invoicebot.example/");
    await userEvent.click(agent.getByRole("button", { name: "Draft from this page" }));
    expect(await agent.findByText("Drafted from InvoiceBot: payment reminders.")).toBeTruthy();
    expect(network.sent(DRAFT)[0]?.body).toEqual({ productUrl: "https://invoicebot.example/" });

    const form = await editor();
    expect(form.getByLabelText<HTMLInputElement>("Name").value).toBe("InvoiceBot");
    expect(form.getByLabelText<HTMLInputElement>("Value prop 2").value).toBe(
      "Works with QuickBooks Online",
    );
    expect(network.sent(CREATE)).toHaveLength(0);
    expect(await violations()).toEqual([]);
    await userEvent.click(form.getByRole("button", { name: "Save offer" }));
    await waitFor(() => {
      expect(currentPath()).toBe(`/offers/${OFFER_ID}`);
    });
    expect(network.sent(CREATE)[0]?.body).toEqual({
      ...DRAFTED.offer,
      pricing: { text: null, published: false },
    });
  });

  it("says what is missing before saving, and why the agent could not read a page", async () => {
    const network = installNetwork(
      offerRoutes({ [DRAFT]: () => apiError(422, "offer.page_unreachable") }),
    );
    renderAppAt("/offers/new");
    const form = await editor();
    await userEvent.click(form.getByRole("button", { name: "Save offer" }));
    expect(form.getByText("Give the offer a name.")).toBeTruthy();
    expect(form.getByText("Say in one sentence what the product does.")).toBeTruthy();
    await userEvent.click(form.getByLabelText("Replies may name these prices"));
    expect(form.getByText("Write the prices replies may name, or clear the box.")).toBeTruthy();
    expect(network.sent(CREATE)).toHaveLength(0);
    const agent = within(screen.getByRole("form", { name: "Draft from your product page" }));
    await userEvent.type(agent.getByLabelText("Page to read"), "https://invoicebot.example");
    await userEvent.click(agent.getByRole("button", { name: "Draft from this page" }));
    expect(await agent.findByText(/The agent could not read that page/)).toBeTruthy();
  });
});

describe("editing an offer", () => {
  it("AC-F033-1 saves an edit as the next version; an earlier version is read only", async () => {
    const network = installNetwork(
      offerRoutes({ [SAVE]: () => json(200, offer({ version: 3, contentVersion: 3 })) }),
    );
    renderAppAt(`/offers/${OFFER_ID}`);
    await screen.findByRole("heading", { level: 1, name: "InvoiceBot" });
    expect(screen.getByText(/reply drafts use this offer/)).toBeTruthy();
    const form = await editor();
    await userEvent.click(form.getByRole("button", { name: "Add a proof point" }));
    await userEvent.type(form.getByLabelText("Proof point 2"), "Used by [[CUSTOMER]");
    await userEvent.click(form.getByRole("button", { name: "Remove value prop 1" }));
    await userEvent.click(form.getByRole("button", { name: "Save as version 3" }));
    await waitFor(() => {
      expect(network.sent(SAVE)).toHaveLength(1);
    });
    expect(network.sent(SAVE)[0]?.body).toMatchObject({
      version: 2,
      valueProps: ["Stops each reminder the moment a client pays"],
      proofPoints: ["[Your proof point, from the offer]", "Used by [CUSTOMER]"],
    });

    await userEvent.click(screen.getByRole("combobox", { name: "Version to show" }));
    await userEvent.click(await screen.findByRole("option", { name: "Version 1" }));
    expect(await screen.findByText("You are looking at version 1.")).toBeTruthy();
    expect(screen.queryByRole("form", { name: "Offer" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove answer" })).toBeNull();
  });

  it("CL-UI-04 says when someone saved a newer version first", async () => {
    installNetwork(offerRoutes({ [SAVE]: () => apiError(409, "offer.version_changed") }));
    renderAppAt(`/offers/${OFFER_ID}`);
    const form = await editor();
    await userEvent.type(form.getByLabelText("Name"), " Pro");
    await userEvent.click(form.getByRole("button", { name: "Save as version 3" }));
    expect(await form.findByText(/Someone saved a newer version/)).toBeTruthy();
  });
});

describe("approved answers", () => {
  it("AC-F033-3 lists the offer's approved answers, adds one and removes one", async () => {
    const network = installNetwork(
      offerRoutes({
        [ADD_ANSWER]: () =>
          json(201, {
            number: 2,
            question: "Can reminders go out in German?",
            answer: "Yes.",
            draftId: null,
            savedBy: "u1",
            savedAt: 1,
          }),
        [REMOVE_ANSWER]: () => json(200, offer().answers[0]),
      }),
    );
    renderAppAt(`/offers/${OFFER_ID}`);
    const answers = within(await screen.findByRole("region", { name: "Approved answers" }));
    expect(await answers.findByText(QUESTION)).toBeTruthy();
    const add = within(answers.getByRole("form", { name: "Add an approved answer" }));
    await userEvent.type(add.getByLabelText("Question"), "Can reminders go out in German?");
    await userEvent.type(add.getByLabelText("Answer"), "Yes.");
    await userEvent.click(add.getByRole("button", { name: "Add answer" }));
    await waitFor(() => {
      expect(network.sent(ADD_ANSWER)[0]?.body).toEqual({
        question: "Can reminders go out in German?",
        answer: "Yes.",
        draftId: null,
      });
    });
    await userEvent.click(answers.getByRole("button", { name: "Remove answer" }));
    await waitFor(() => {
      expect(network.sent(REMOVE_ANSWER)).toHaveLength(1);
    });
    expect(await violations()).toEqual([]);
  });
});
