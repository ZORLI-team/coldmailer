// CR-151: setting up as one path. A new workspace starts from its website's
// address: the offer, the persona and a first sequence are drafted, checked
// and saved together, then the next step opens; and each step's screen says
// which step it is and leads to the next. Scripted network, fake values only.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { API, apiError, installNetwork, json, type Routes } from "./fixtures/fake-api.ts";
import {
  emptyWorkspace,
  HOME,
  mailbox,
  openHome,
  readyWorkspace,
  resetHome,
  violations,
} from "./fixtures/home-page.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetHome.before();
  window.sessionStorage.clear();
});
afterEach(resetHome.after);

const DRAFT_OFFER = `POST ${API}/v1/offers/draft`;
const DRAFT_PERSONA = `POST ${API}/v1/personas/draft`;
const CREATE_OFFER = `POST ${API}/v1/offers`;
const CREATE_PERSONA = `POST ${API}/v1/personas`;
const TEMPLATES = `GET ${API}/v1/template-library/sequences`;
const START_SEQUENCE = `POST ${API}/v1/template-library/sequences/tpl_1/start`;

const offer = {
  name: "InvoiceBot",
  oneLiner: "InvoiceBot reminds clients to pay.",
  productUrl: "https://invoicebot.example/",
  valueProps: ["Stops when a client pays"],
  proofPoints: [],
  pricing: { text: null, published: false },
};
const list = (...values: string[]) => ({ values, why: null });
const persona = {
  name: "Agency finance lead",
  offerId: null,
  titles: list("Head of Finance"),
  seniority: list("head"),
  companies: {
    industries: ["Agencies"],
    employeesMin: 20,
    employeesMax: 200,
    locations: [],
    why: null,
  },
  signals: list(),
  keywords: list(),
  negatives: list(),
  pains: list(),
  disqualifiers: list("Freelancers"),
  research: { pages: [], maxPages: 5, fitThreshold: 60, why: null },
};
const template = {
  id: "tpl_1",
  name: "Three short emails",
  steps: [{ delayDays: 0 }, { delayDays: 3 }, { delayDays: 6 }],
};

function drafting(extra: Routes = {}): Routes {
  return emptyWorkspace({
    [DRAFT_OFFER]: () =>
      json(200, { offer, page: { url: offer.productUrl, title: "InvoiceBot home" } }),
    [DRAFT_PERSONA]: () => json(200, { persona }),
    [TEMPLATES]: () => json(200, { items: [template], industries: [] }),
    [CREATE_OFFER]: () => json(201, { id: "ofr_1", version: 1, ...offer }),
    [CREATE_PERSONA]: () => json(201, { id: "per_1", version: 1, ...persona }),
    [START_SEQUENCE]: () => json(201, { id: "seq_1", version: 1, name: template.name }),
    ...extra,
  });
}

async function readWebsite(address = "invoicebot.example") {
  renderAppAt("/start");
  const user = userEvent.setup();
  await user.type(await screen.findByRole("textbox", { name: "Website address" }), address);
  await user.click(screen.getByRole("button", { name: "Read my website" }));
  return user;
}

describe("starting from the website", () => {
  it("CR-151 a new workspace's Home leads with it, with one primary action", async () => {
    installNetwork(emptyWorkspace());
    await openHome();
    const card = screen.getByRole("region", { name: "Start with your website" });
    expect(
      within(card).getByRole("link", { name: "Start with my website" }).getAttribute("href"),
    ).toBe("/start");
    expect(document.querySelectorAll("main .ce-btn--primary")).toHaveLength(1);
    expect(await violations()).toEqual([]);
  });

  it("CR-151 a workspace that already has an offer is not asked to start over", async () => {
    installNetwork(
      emptyWorkspace({
        [HOME.offers]: () =>
          json(200, { items: [{ id: "ofr_1", name: "InvoiceBot", version: 1 }], next: null }),
      }),
    );
    await openHome();
    expect(screen.queryByRole("region", { name: "Start with your website" })).toBeNull();
  });

  it("CR-151 drafts all three from an address typed without https, saves what was corrected, and opens the next step", async () => {
    const network = installNetwork(drafting());
    const user = await readWebsite();
    const drafts = await screen.findByRole("heading", { level: 2, name: "Check the drafts" });
    expect(document.activeElement).toBe(drafts);
    expect(network.sent(DRAFT_OFFER)[0]?.body).toEqual({
      productUrl: "https://invoicebot.example",
    });
    const who = await screen.findByRole("region", { name: "Who to write to" });
    const titles = await within(who).findByRole("textbox", { name: "Job titles, one a line" });
    expect(within(who).getByText("20 to 200")).toBeTruthy();
    expect(screen.getByText(/^3 emails over 9 days/)).toBeTruthy();
    expect(await violations()).toEqual([]);
    expect(network.sent(CREATE_OFFER)).toHaveLength(0);

    await user.type(titles, "\nFounder");
    await user.click(screen.getByRole("button", { name: "Save and go on to: Connect a mailbox" }));
    await waitFor(() => {
      expect(window.location.pathname).toBe("/mailboxes/connect");
    });
    expect(network.sent(CREATE_PERSONA)[0]?.body).toMatchObject({
      offerId: "ofr_1",
      scope: "shared",
      titles: { values: ["Head of Finance", "Founder"] },
    });
    expect(network.sent(START_SEQUENCE)).toHaveLength(1);
  });

  it("CR-151 an address that is not public is refused in words before anything is read", async () => {
    const network = installNetwork(drafting());
    await readWebsite("http://localhost");
    expect(
      await screen.findByText("Enter a public address, such as https://example.com."),
    ).toBeTruthy();
    expect(network.sent(DRAFT_OFFER)).toHaveLength(0);
  });

  it("CR-151 when no persona can be drafted, the offer is kept and the draft can be asked for again", async () => {
    let asked = 0;
    installNetwork(
      drafting({
        [DRAFT_PERSONA]: () =>
          ++asked === 1 ? apiError(422, "persona.draft_failed") : json(200, { persona }),
      }),
    );
    const user = await readWebsite();
    await screen.findByText(/could not draft a persona from this offer/);
    expect(screen.getByDisplayValue("InvoiceBot")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Draft the persona again" }));
    expect(await screen.findByDisplayValue("Agency finance lead")).toBeTruthy();
  });

  it("CR-151 saving waits for the sequences to load, so none is left out", async () => {
    const network = installNetwork(drafting());
    // The library answers only when the test lets it.
    let answer: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const scripted = globalThis.fetch;
    vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes("/v1/template-library/sequences")) await held;
      return scripted(input, init);
    });
    const user = await readWebsite();
    await screen.findByDisplayValue("Agency finance lead");
    const save = () => screen.getByRole<HTMLButtonElement>("button", { name: /^Save and go/ });
    expect(save().disabled).toBe(true);
    answer();
    await waitFor(() => {
      expect(save().disabled).toBe(false);
    });
    await user.click(save());
    await waitFor(() => {
      expect(network.sent(START_SEQUENCE)).toHaveLength(1);
    });
  });

  it("CR-151 a save that fails part way is tried again without a second offer", async () => {
    let tried = 0;
    const network = installNetwork(
      drafting({
        [CREATE_PERSONA]: () =>
          ++tried === 1
            ? apiError(403, "auth.forbidden")
            : json(201, { id: "per_1", version: 1, ...persona }),
      }),
    );
    const user = await readWebsite();
    await screen.findByDisplayValue("Agency finance lead");
    const save = () => screen.getByRole("button", { name: /^Save and go on to/ });
    await user.click(save());
    await screen.findByText("Your role cannot change personas. Ask a workspace admin.");
    await user.click(save());
    await waitFor(() => {
      expect(window.location.pathname).toBe("/mailboxes/connect");
    });
    expect(network.sent(CREATE_OFFER)).toHaveLength(1);
  });
});

describe("the setup bar", () => {
  const working = () => {
    window.sessionStorage.setItem("ce-setup-path", "1");
  };
  const bar = () => screen.findByRole("region", { name: "Setup steps" });

  it("CR-151 Home's step button turns it on: the step's screen says where it is and offers the next one", async () => {
    installNetwork(emptyWorkspace());
    await openHome();
    const next = screen.getByRole("region", { name: "Next step · 1 of 8" });
    await userEvent.click(within(next).getByRole("link", { name: "Connect a mailbox" }));
    const path = await bar();
    expect(within(path).getByRole("status").textContent).toBe(
      "Step 1 of 8: Connect a mailbox. Do it here.",
    );
    expect(
      within(path).getByRole("link", { name: "Skip for now: Add a sending domain" }),
    ).toBeTruthy();
    await userEvent.click(within(path).getByRole("link", { name: "Finish later" }));
    await screen.findByRole("region", { name: "Setup" });
    expect(window.sessionStorage.getItem("ce-setup-path")).toBeNull();
  });

  it("CR-151 once the step is done, the next one is the primary action", async () => {
    working();
    installNetwork(emptyWorkspace({ [HOME.mailboxes]: () => json(200, { items: [mailbox()] }) }));
    renderAppAt("/mailboxes");
    const path = await bar();
    expect(within(path).getByRole("status").textContent).toBe(
      "Step 1 of 8: Connect a mailbox. Done.",
    );
    const next = within(path).getByRole("link", { name: "Next: Add a sending domain" });
    expect(next.getAttribute("href")).toBe("/mailboxes/domains");
    expect(next.className).toContain("ce-btn--primary");
  });

  it("CR-151 is not shown on an ordinary visit, nor once a campaign has launched", async () => {
    installNetwork(readyWorkspace());
    working();
    renderAppAt("/offers/new");
    await screen.findByRole("heading", { level: 1 });
    await waitFor(() => {
      expect(window.sessionStorage.getItem("ce-setup-path")).toBeNull();
    });
    expect(screen.queryByRole("region", { name: "Setup steps" })).toBeNull();
  });
});
