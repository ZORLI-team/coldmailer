// T-094: the inbox and the campaigns list in the redesign's three shapes
// (F-028, F-030, F-042; CR-114, boards Inbox, TabletInbox, MobileInbox,
// MobileThread, Campaigns and MobileCampaigns) in jsdom. The window's width
// is told through matchMedia; the real layouts run in Chromium in
// e2e/responsive.e2e.ts.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PHONE_QUERY, TABLET_QUERY } from "../src/components/layout/viewport.ts";
import { CAMPAIGNS, CAMPAIGN_ID, campaignRoutes, campaignSummary } from "./fixtures/campaigns.ts";
import { API, installNetwork, json } from "./fixtures/fake-api.ts";
import { DRAFT, inboxRoutes, installSockets, PRIYA } from "./fixtures/inbox.ts";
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
  installSockets();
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

const APPROVE = `POST ${API}/v1/drafts/${DRAFT}/approve`;
const REWRITE = `POST ${API}/v1/drafts/${DRAFT}/rewrite`;
const DRAFT_CAMPAIGN = "cmp_01JD0000000000000000000002";

function twoCampaigns() {
  return json(200, {
    items: [
      campaignSummary(),
      campaignSummary({
        id: DRAFT_CAMPAIGN,
        name: "Agency founders",
        status: "draft",
        launchedAt: null,
      }),
    ],
    next: null,
    nextCursor: null,
  });
}

describe("the inbox on a phone and a tablet", () => {
  it("AC-F028-2 T-094 below 1200 px the list starts with the title, Search, Filters and one row of pills; the rest is in the Filters sheet", async () => {
    useWidth(375);
    installNetwork(inboxRoutes());
    renderAppAt("/inbox");
    const list = await screen.findByRole("region", { name: "Conversations" });
    await within(list).findByRole("heading", { level: 1, name: "Inbox" });
    const pills = await within(list).findByRole("group", { name: "Show" });
    await within(pills).findByRole("button", { name: "Needs reply 4" });
    expect(pills.className).toContain("ce-inbox__pills");
    // Whose mail, the search box and saved views wait behind their buttons.
    expect(within(list).queryByRole("radiogroup", { name: "Which mailboxes" })).toBeNull();
    expect(within(list).queryByRole("search")).toBeNull();
    expect(within(list).queryByRole("button", { name: /Saved views/ })).toBeNull();
    await within(list).findByRole("link", { name: /priya@copperleafdigital.example/ });

    await userEvent.click(within(list).getByRole("button", { name: "Filters" }));
    const sheet = await screen.findByRole("dialog", { name: "Filters" });
    expect(within(sheet).getByRole("button", { name: /Saved views/ })).toBeTruthy();
    await userEvent.click(within(sheet).getByRole("radio", { name: "Team" }));
    await waitFor(() => {
      expect(currentPath()).toBe("/inbox?view=team");
    });
    await userEvent.click(within(sheet).getByRole("button", { name: "Show conversations" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Filters" })).toBeNull();
    });
    expect(within(list).getByRole("button", { name: "Filters, 1 on" })).toBeTruthy();
    expect(await violations()).toEqual([]);
  });

  it("AC-F028-3 T-094 Search opens the search under the title, and stays open while a search is on", async () => {
    useWidth(834);
    installNetwork(
      inboxRoutes({
        [`GET ${API}/v1/threads?view=all&filter=all&q=QuickBooks`]: () =>
          json(200, { items: [], next: null, nextCursor: null }),
        [`GET ${API}/v1/threads/counts?view=all&q=QuickBooks`]: () =>
          json(200, { counts: { all: 0 } }),
      }),
    );
    renderAppAt("/inbox");
    const list = await screen.findByRole("region", { name: "Conversations" });
    const open = await within(list).findByRole("button", { name: "Search mail" });
    expect(open.getAttribute("aria-expanded")).toBe("false");
    await userEvent.click(open);
    expect(open.getAttribute("aria-expanded")).toBe("true");
    const box = within(list).getByRole("searchbox", { name: "Search conversations" });
    await userEvent.type(box, "QuickBooks{Enter}");
    await waitFor(() => {
      expect(currentPath()).toBe("/inbox?filter=all&q=QuickBooks");
    });
    expect(within(list).getByRole("search", { name: "Search conversations" })).toBeTruthy();
    // Closing Search clears it.
    await userEvent.click(within(list).getByRole("button", { name: "Search mail" }));
    await waitFor(() => {
      expect(currentPath()).toBe("/inbox?filter=all");
    });
    expect(within(list).queryByRole("search")).toBeNull();
  });

  it("AC-F030-2 T-094 below 1200 px the reply's actions are Approve and send, Save edit and one More actions menu; nothing is approved without the click", async () => {
    useWidth(375);
    const network = installNetwork(
      inboxRoutes({
        [REWRITE]: () => json(200, { draft: { id: DRAFT } }),
        [APPROVE]: () => json(200, { draft: { id: DRAFT } }),
      }),
    );
    renderAppAt(`/inbox?thread=${PRIYA}`);
    const form = await screen.findByRole("form", { name: "Reply" });
    // The bar follows the form, tied to it, so it sticks for the whole thread.
    const bar = screen.getByRole("group", { name: "Reply actions" });
    expect(bar.className).toContain("ce-inbox__actions--bar");
    expect(form.contains(bar)).toBe(false);
    expect(within(bar).getByRole("button", { name: "Approve and send" }).getAttribute("form")).toBe(
      form.id,
    );
    expect(
      within(bar)
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label") ?? button.textContent),
    ).toEqual(["Approve and send", "Save edit", "More actions"]);
    // The back link to the list is part of the thread's own screen.
    expect(screen.getByRole("link", { name: "Back to conversations" }).getAttribute("href")).toBe(
      "/inbox",
    );
    await userEvent.click(within(bar).getByRole("button", { name: "More actions" }));
    const menu = await screen.findByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["Make it shorter", "Ask for changes", "Discard"]);
    await userEvent.click(within(menu).getByRole("menuitem", { name: "Make it shorter" }));
    await waitFor(() => {
      expect(network.sent(REWRITE)).toHaveLength(1);
    });
    expect(network.sent(APPROVE)).toHaveLength(0);
    expect(await violations()).toEqual([]);
    // The bar's Approve and send submits the form it is tied to: a person's click.
    await userEvent.click(
      await within(screen.getByRole("group", { name: "Reply actions" })).findByRole("button", {
        name: "Approve and send",
      }),
    );
    await waitFor(() => {
      expect(network.sent(APPROVE)[0]?.body).toEqual({ version: 1 });
    });
  });

  it("T-094 on a desktop every reply action is its own button and the list keeps its filters in view", async () => {
    installNetwork(inboxRoutes());
    renderAppAt(`/inbox?thread=${PRIYA}`);
    const form = await screen.findByRole("form", { name: "Reply" });
    expect(within(form).queryByRole("group", { name: "Reply actions" })).toBeNull();
    for (const name of ["Approve and send", "Save edit", "Make it shorter", "Discard"])
      expect(within(form).getByRole("button", { name })).toBeTruthy();
    const list = screen.getByRole("region", { name: "Conversations" });
    expect(within(list).getByRole("radiogroup", { name: "Which mailboxes" })).toBeTruthy();
    expect(within(list).getByRole("search", { name: "Search conversations" })).toBeTruthy();
    expect(within(list).queryByRole("button", { name: "Filters" })).toBeNull();
  });
});

describe("the campaigns list in three shapes", () => {
  it("AC-F042-1 T-094 on a phone each campaign is a stacked row: its name, status chip, target, and one action for a draft", async () => {
    useWidth(375);
    installNetwork(campaignRoutes({ [CAMPAIGNS]: twoCampaigns }));
    renderAppAt("/campaigns");
    const cards = await screen.findByRole("list", { name: "Campaigns" });
    expect(screen.queryByRole("table")).toBeNull();
    const rows = within(cards).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    const [running, draft] = rows;
    if (running === undefined || draft === undefined) throw new Error("two rows expected");
    expect(
      within(running).getByRole("link", { name: "Agency finance leads" }).getAttribute("href"),
    ).toBe(`/campaigns/${CAMPAIGN_ID}`);
    expect(within(running).getByText("Running")).toBeTruthy();
    expect(within(running).getByText(/InvoiceBot to Agency finance lead, version 3/)).toBeTruthy();
    expect(within(running).getAllByRole("link")).toHaveLength(1);
    expect(within(draft).getByText("Draft")).toBeTruthy();
    expect(
      within(draft).getByRole("link", { name: "Continue setting up" }).getAttribute("href"),
    ).toBe(`/campaigns/new?draft=${DRAFT_CAMPAIGN}`);
    // While one sends, the safety stop is on the page.
    expect(screen.getByText("1 campaign is sending")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pause all sending" })).toBeTruthy();
    expect(await violations()).toEqual([]);
  });

  it("AC-F042-1 T-094 on a tablet the table has the key columns, and on a desktop every column, each row with its action", async () => {
    useWidth(834);
    installNetwork(campaignRoutes({ [CAMPAIGNS]: twoCampaigns }));
    const { unmount } = renderAppAt("/campaigns");
    const tablet = await screen.findByRole("table", { name: "Campaigns, newest first" });
    expect(
      within(tablet)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual([
      "",
      "Campaign",
      "Status",
      "Sent, 30 days",
      "Replies, 30 days",
      "Launched",
      "Action",
    ]);
    expect(
      within(tablet).getAllByText("InvoiceBot to Agency finance lead, version 3"),
    ).toHaveLength(2);
    const open = within(tablet).getByRole("link", { name: "Open" });
    expect(open.getAttribute("href")).toBe(`/campaigns/${CAMPAIGN_ID}`);
    expect(open.getAttribute("aria-describedby")).toBe(`campaign-name-${CAMPAIGN_ID}`);
    expect(
      within(tablet).getByRole("link", { name: "Continue setting up" }).getAttribute("href"),
    ).toBe(`/campaigns/new?draft=${DRAFT_CAMPAIGN}`);
    expect(screen.queryByText("1 campaign is sending")).toBeNull();
    expect(await violations()).toEqual([]);
    unmount();

    useWidth(1280);
    renderAppAt("/campaigns");
    const desktop = await screen.findByRole("table", { name: "Campaigns, newest first" });
    expect(
      within(desktop)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual([
      "",
      "Campaign",
      "Status",
      "Offer and persona",
      "Sequence",
      "Sent, 30 days",
      "Replies, 30 days",
      "Launched",
      "Action",
    ]);
    expect(await violations()).toEqual([]);
  });

  it("T-094 with no campaigns the page offers both ways: the wizard and the prompt for an agent", async () => {
    useWidth(375);
    installNetwork(
      campaignRoutes({ [CAMPAIGNS]: () => json(200, { items: [], next: null, nextCursor: null }) }),
    );
    renderAppAt("/campaigns");
    await screen.findByRole("heading", { level: 2, name: "No campaigns yet" });
    const wizard = screen.getAllByRole("link", { name: "New campaign" });
    expect(wizard.map((link) => link.getAttribute("href"))).toEqual([
      "/campaigns/new",
      "/campaigns/new",
    ]);
    expect(screen.getByText(/create a draft campaign/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy prompt" })).toBeTruthy();
    expect(screen.getByText(/It never sends, launches or approves/)).toBeTruthy();
    expect(await violations()).toEqual([]);
  });
});
