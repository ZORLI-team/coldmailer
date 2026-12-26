// T-093: the new campaign wizard (F-042; CR-114, boards CampaignWizard,
// TabletWizard and MobileWizard) in jsdom, from a scripted network whose
// fake keeps the draft as the API would. Offer, persona and sequence save
// the draft, and the wizard resumes from the server at the first step not
// done. Mailboxes and the footer are saved to it. The review lists
// everything and launches only after a person confirms.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PHONE_QUERY, TABLET_QUERY } from "../src/components/layout/viewport.ts";
import {
  CAMPAIGN_ID,
  CREATE,
  FOOTER,
  LAUNCH,
  MAILBOX_ID,
  OFFER_ID,
  PERSONA_ID,
  SEQUENCE_ID,
  UPDATE,
  wizardRoutes,
  type DraftState,
} from "./fixtures/campaign-wizard.ts";
import { OFFERS } from "./fixtures/campaigns.ts";
import { API, installNetwork, json, type Routes } from "./fixtures/fake-api.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

const standIn = window.matchMedia.bind(window);

function useWidth(width: number): void {
  const limits: Record<string, number> = { [PHONE_QUERY]: 834, [TABLET_QUERY]: 1200 };
  window.matchMedia = (query: string) =>
    ({
      matches: width < (limits[query] ?? 0),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }) as unknown as MediaQueryList;
}

beforeEach(() => {
  resetSdk();
});

afterEach(() => {
  window.matchMedia = standIn;
});

async function violations(): Promise<string[]> {
  const result = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

function start(draft: DraftState | null = null, companies = 7, extra: Routes = {}) {
  const fake = wizardRoutes(draft, extra, companies);
  const network = installNetwork(fake.routes);
  fake.attach(network);
  return { network, state: fake.state };
}

const title = (name: string) => screen.findByRole("heading", { level: 1, name });
const pick = (name: RegExp) => userEvent.click(screen.getByRole("radio", { name }));
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));

const WITH_POOL: DraftState = {
  name: "InvoiceBot to Agency finance lead",
  status: "draft",
  mailboxIds: [MAILBOX_ID],
  footer: FOOTER,
};

describe("the new campaign wizard", () => {
  it("CR-138 a hand-edited address with a number for an id opens the wizard instead of an error page", async () => {
    start();
    renderAppAt("/campaigns/new?offer=1&persona=2&draft=true");
    await title("What are you selling?");
    expect(screen.queryByText("This page stopped working")).toBeNull();
  });

  it("T-093 offer, persona and sequence save the draft, and it resumes from the server at its first step not done", async () => {
    const { network } = start();
    renderAppAt("/campaigns/new");
    await title("What are you selling?");
    const entries = window.history.length;
    expect(screen.getByText("Step 1 of 6")).toBeTruthy();
    const steps = screen.getByRole("navigation", { name: "Steps" });
    expect(within(steps).getByText("Offer").closest("[aria-current]")).toBeTruthy();
    // A step not reached yet cannot be opened.
    expect(within(steps).queryByRole("button", { name: /Review and launch/ })).toBeNull();
    expect(await violations()).toEqual([]);

    await pick(/^InvoiceBot/);
    await press("Continue to persona");
    const persona = await title("Who are you writing to?");
    // CR-139: focus lands on the new question, not on a button that is gone.
    await waitFor(() => {
      expect(document.activeElement).toBe(persona);
    });
    // The pick lives in the address, so a reload keeps it; nothing is in browser storage.
    expect(currentPath()).toContain(`offer=${OFFER_ID}`);
    expect(window.localStorage.length).toBe(0);
    // Only the personas written for the offer, or for none (CR-139), are offered.
    expect(screen.queryByRole("radio", { name: /Founder of a seed-stage SaaS/ })).toBeNull();
    expect(screen.getByRole("radio", { name: /^Head of operations/ })).toBeTruthy();
    await pick(/^Agency finance lead/);
    await press("Continue to sequence");

    await title("Which emails does it send?");
    const name = screen.getByRole<HTMLInputElement>("textbox", { name: "Campaign name" });
    expect(name.value).toBe("InvoiceBot to Agency finance lead");
    await userEvent.clear(name);
    await userEvent.type(name, "Agency finance leads");
    await pick(/^Agency finance leads/);
    expect(network.sent(CREATE)).toHaveLength(0);
    await press("Save and continue");
    await title("Which mailboxes send it?");
    expect(network.sent(CREATE)[0]?.body).toEqual({
      name: "Agency finance leads",
      personaId: PERSONA_ID,
      offerId: OFFER_ID,
      sequenceId: SEQUENCE_ID,
      mailboxIds: [],
      subjects: [],
    });
    expect(currentPath()).toContain(`draft=${CAMPAIGN_ID}`);
    // CR-139: the wizard is one history entry, so the browser's Back cannot
    // return to the address from before the draft was saved.
    expect(window.history.length).toBe(entries);
    expect(screen.getByText("Agency finance leads · saved as a draft")).toBeTruthy();

    // Opening the draft again (a reload, or another device) lands on its first step not done.
    renderAppAt(`/campaigns/new?draft=${CAMPAIGN_ID}`);
    await title("Which mailboxes send it?");
  });

  it("CR-156 the mailboxes step shows the workspace's own daily cap, not the default", async () => {
    const value = {
      dailyCap: 12,
      rampStartPerDay: 3,
      rampStepPerDay: 1,
      spacingMinSeconds: 240,
      spacingMaxSeconds: 540,
      bouncePauseRate: 0.03,
      bouncePauseMin: 3,
      firstEmailMaxWords: 120,
      firstEmailMaxLinks: 0,
    };
    start({ ...WITH_POOL, mailboxIds: [], footer: null }, 7, {
      [`GET ${API}/v1/settings/sending`]: () =>
        json(200, {
          setting: { section: "sending", value, version: 1, updatedAt: null, updatedBy: null },
        }),
    });
    renderAppAt(`/campaigns/new?draft=${CAMPAIGN_ID}`);
    await title("Which mailboxes send it?");
    expect(
      await screen.findByText(/Each sends at most 12 emails a day once warmed up/),
    ).toBeTruthy();
  });

  it("AC-F042-1 T-093 the mailboxes and footer are saved to the draft; the review lists everything and launches after a confirmation", async () => {
    const { network } = start({ ...WITH_POOL, mailboxIds: [], footer: null });
    renderAppAt(`/campaigns/new?draft=${CAMPAIGN_ID}`);
    await title("Which mailboxes send it?");
    const save = screen.getByRole<HTMLButtonElement>("button", { name: "Save and continue" });
    expect(save.disabled).toBe(true);
    await userEvent.click(screen.getByRole("checkbox", { name: /^founder@example.com/ }));
    await userEvent.type(screen.getByLabelText("Postal address"), FOOTER.postalAddress);
    await userEvent.click(save);
    await title("Which companies can it write to?");
    expect(network.sent(UPDATE)[0]?.body).toEqual({ mailboxIds: [MAILBOX_ID], footer: FOOTER });
    expect(screen.getByText("7 companies are ready to be scored and reviewed.")).toBeTruthy();
    await press("Continue to review");

    await title("Check it, then launch");
    const review = within(screen.getByRole("list", { name: "The campaign" }));
    expect(review.getByText("InvoiceBot")).toBeTruthy();
    expect(review.getByText("Agency finance lead, version 3")).toBeTruthy();
    expect(review.getByText("founder@example.com")).toBeTruthy();
    expect(review.getByText(FOOTER.postalAddress)).toBeTruthy();
    expect(screen.getByText("Launch checks pass.")).toBeTruthy();
    expect(await violations()).toEqual([]);

    // Launching asks first; Cancel changes nothing.
    await press("Launch campaign");
    let dialog = await screen.findByRole("dialog", {
      name: "Launch InvoiceBot to Agency finance lead?",
    });
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(network.sent(LAUNCH)).toHaveLength(0);
    await press("Launch campaign");
    dialog = await screen.findByRole("dialog", {
      name: "Launch InvoiceBot to Agency finance lead?",
    });
    await userEvent.click(within(dialog).getByRole("button", { name: "Launch campaign" }));
    await waitFor(() => {
      expect(network.sent(LAUNCH)).toHaveLength(1);
    });
    await waitFor(() => {
      expect(currentPath()).toBe(`/campaigns/${CAMPAIGN_ID}`);
    });
  });

  it("AC-F042-1 T-093 Launch stays off while a launch check fails, and the review says what to fix", async () => {
    const { network } = start({ ...WITH_POOL, failing: "domain_failing" });
    renderAppAt(`/campaigns/new?draft=${CAMPAIGN_ID}`);
    await title("Check it, then launch");
    expect(screen.getByText("Fix these before it can launch or resume.")).toBeTruthy();
    expect(
      screen.getByText(/the domain founder@example.com sends from, fails a DNS check/),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Fix example.com" }).getAttribute("href")).toBe(
      "/mailboxes/domains#records-to-fix",
    );
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Launch campaign" }).disabled,
    ).toBe(true);
    expect(network.sent(LAUNCH)).toHaveLength(0);
  });

  it("T-093 an agent's draft opens at its first unfinished step; done steps open again, Change goes back to one", async () => {
    start({ ...WITH_POOL, footer: null });
    renderAppAt(`/campaigns/new?draft=${CAMPAIGN_ID}`);
    await title("Which mailboxes send it?");
    expect(
      screen.getByRole<HTMLInputElement>("checkbox", { name: /founder@example.com/ }).checked,
    ).toBe(true);
    const steps = screen.getByRole("navigation", { name: "Steps" });
    await userEvent.click(within(steps).getByRole("button", { name: "Offer, done" }));
    await title("What are you selling?");
    expect(screen.getByRole<HTMLInputElement>("radio", { name: /^InvoiceBot/ }).checked).toBe(true);
    await press("Continue to persona");
    await title("Who are you writing to?");
    expect(
      screen.getByRole<HTMLInputElement>("radio", { name: /^Agency finance lead/ }).checked,
    ).toBe(true);
    await press("Back");
    await title("What are you selling?");
  });

  it("T-093 the draft's own screen continues it in the wizard", async () => {
    start({ ...WITH_POOL, footer: null });
    renderAppAt(`/campaigns/${CAMPAIGN_ID}`);
    await userEvent.click(await screen.findByRole("link", { name: "Continue setting up" }));
    await title("Which mailboxes send it?");
    expect(currentPath()).toBe(`/campaigns/new?draft=${CAMPAIGN_ID}`);
  });

  it("T-093 below 1200 px the steps are a progress bar with every step under All steps, and help opens from Help", async () => {
    useWidth(834);
    start();
    renderAppAt(`/campaigns/new?offer=${OFFER_ID}`);
    await title("Who are you writing to?");
    expect(screen.getByText("Step 2 of 6 · Persona")).toBeTruthy();
    const bar = screen.getByRole("progressbar", { name: "Wizard progress" });
    expect(bar.getAttribute("aria-valuenow")).toBe("2");
    expect(bar.getAttribute("aria-valuemax")).toBe("6");
    await userEvent.click(screen.getByText("All steps"));
    expect(screen.getByRole("button", { name: "Offer, done" })).toBeTruthy();
    // The agent's prompt follows the question; the guide opens from Help.
    expect(screen.getByRole("button", { name: "Copy prompt" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Help for this step" }));
    const sheet = await screen.findByRole("dialog", { name: "Help" });
    expect(within(sheet).getByText("About this step")).toBeTruthy();
    expect(within(sheet).getByText(/A type of buyer, not a list of people/)).toBeTruthy();
  });

  it("T-093 with nothing to pick yet, a step offers both ways: the screen here and the agent's prompt", async () => {
    installNetwork(
      wizardRoutes(null, { [OFFERS]: () => json(200, { items: [], next: null, nextCursor: null }) })
        .routes,
    );
    renderAppAt("/campaigns/new");
    await title("What are you selling?");
    expect(screen.getByText("Write your offer first")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Write an offer" }).getAttribute("href")).toBe(
      "/offers/new",
    );
    expect(screen.getByText(/draft an offer from my product page/)).toBeTruthy();
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Continue to persona" }).disabled,
    ).toBe(true);
  });
});
