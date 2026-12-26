// CR-150: what waits for a person, where they already are. The navigation
// counts replies and first emails; Home shows them with today's sending once
// a campaign runs; a campaign shows its own numbers and does not tell a
// running campaign it cannot launch; settings marks one page as current.
// From a scripted network; fake values only.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CAMPAIGN,
  CAMPAIGN_ID,
  CAMPAIGNS,
  campaign,
  campaignRoutes,
  campaignSummary,
} from "./fixtures/campaigns.ts";
import { API, apiError, installNetwork, json, type Routes } from "./fixtures/fake-api.ts";
import {
  emptyWorkspace,
  openHome,
  readyWorkspace,
  resetHome,
  violations,
} from "./fixtures/home-page.ts";
import { COUNT } from "./fixtures/inbox.ts";
import { mailbox as health, sending } from "./fixtures/mailbox-health.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { results, RESULTS } from "./fixtures/results.ts";
import { QUEUE, queueItem } from "./fixtures/review.ts";
import { setSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(resetHome.before);
afterEach(resetHome.after);

const HEALTH = `GET ${API}/v1/mailboxes/health`;

const waiting: Routes = {
  [COUNT]: () => json(200, { counts: { all: 9, needs_reply: 4 } }),
  [QUEUE]: () => json(200, { items: [queueItem()], next: null, nextCursor: null }),
  [HEALTH]: () => json(200, { items: [health(), health({ id: "mbx_2", status: "stopped" })] }),
  [RESULTS]: () => json(200, results()),
};

describe("what waits for a person", () => {
  it("CR-150 the navigation counts replies and first emails, in words for a screen reader", async () => {
    installNetwork(readyWorkspace(waiting));
    renderAppAt("/");
    const nav = await screen.findByRole("navigation", { name: "Main" });
    expect(await within(nav).findByRole("link", { name: /^Inbox\s+4 to answer$/ })).toBeTruthy();
    expect(within(nav).getByRole("link", { name: /^Review\s+1 to review$/ })).toBeTruthy();
    expect(within(nav).getByRole("link", { name: "Companies" })).toBeTruthy();
  });

  it("CR-150 once a campaign runs, Home shows what waits, what went out today and what came back", async () => {
    installNetwork(readyWorkspace(waiting));
    renderAppAt("/");
    const now = await screen.findByRole("region", { name: "Now" });
    const tiles = within(now).getAllByRole("listitem");
    expect(tiles.map((tile) => tile.textContent)).toEqual([
      "4 threads need a replyAnswer in the inbox",
      "1 first email to reviewReview and approve",
      "36 sent todayUp to 30 a day from your mailboxes",
      "96 replies in 30 daysFrom 1,240 sent. See results",
    ]);
    expect(
      within(now).getByRole("link", { name: "Answer in the inbox" }).getAttribute("href"),
    ).toBe("/inbox");
    expect(await violations()).toEqual([]);
  });

  it("CR-150 says so when no mailbox can send, and leaves out what the role may not read", async () => {
    installNetwork(
      readyWorkspace({
        ...waiting,
        [QUEUE]: () => apiError(403, "auth.forbidden"),
        [HEALTH]: () =>
          json(200, {
            items: [health({ sending: sending({ slotsToday: 0, domain: "failing" }) })],
          }),
      }),
    );
    renderAppAt("/");
    const now = await screen.findByRole("region", { name: "Now" });
    expect(within(now).getByRole("link", { name: /No mailbox can send now/ })).toBeTruthy();
    expect(within(now).queryByText(/to review/)).toBeNull();
  });

  it("CR-150 a new workspace with nothing waiting shows its next step, not a row of zeros", async () => {
    installNetwork(emptyWorkspace());
    await openHome();
    expect(screen.queryByRole("region", { name: "Now" })).toBeNull();
  });

  it("CR-150 with no workspace yet, the workspace menu opens from the page itself", async () => {
    setSdk({ currentWorkspace: null, workspaces: [] });
    installNetwork(emptyWorkspace());
    renderAppAt("/");
    const how = await screen.findByRole("region", { name: "How to make it" });
    await userEvent.click(within(how).getByRole("button", { name: "Open the workspace menu" }));
    expect(within(how).getByRole("menu", { name: "BuildBase workspaces" })).toBeTruthy();
  });
});

describe("a running campaign", () => {
  const ownResults = `${RESULTS}?campaignId=${CAMPAIGN_ID}&days=90`;

  it("CR-150 shows its own numbers, and what to fix without saying it cannot launch", async () => {
    installNetwork(
      campaignRoutes({
        ...waiting,
        [ownResults]: () => json(200, results({ campaignId: CAMPAIGN_ID })),
        [CAMPAIGN]: () =>
          json(
            200,
            campaign({
              checks: [
                {
                  key: "main_domain",
                  mailboxId: null,
                  ok: false,
                  problem: "main_domain_unset",
                  slots: [],
                },
              ],
            }),
          ),
      }),
    );
    renderAppAt(`/campaigns/${CAMPAIGN_ID}`);
    const doing = await screen.findByRole("region", { name: "How it is doing" });
    // The figure, and the total of the chart under it (CR-206).
    expect(within(doing).getAllByText("1,240")).toHaveLength(2);
    expect(within(doing).getByRole("link", { name: "Open its results" }).getAttribute("href")).toBe(
      `/results?campaign=${CAMPAIGN_ID}&days=90`,
    );
    expect(screen.getByText("It is running, but something needs fixing.")).toBeTruthy();
    expect(screen.queryByText("Fix these before it can launch or resume.")).toBeNull();
  });

  it("CR-150 the list has each campaign's sent and replies, and none for a draft", async () => {
    const draft = campaignSummary({
      id: "cmp_01JD0000000000000000000002",
      name: "Studios",
      status: "draft",
      launchedAt: null,
    });
    installNetwork(
      campaignRoutes({
        [CAMPAIGNS]: () =>
          json(200, { items: [draft, campaignSummary()], next: null, nextCursor: null }),
        [RESULTS]: () =>
          json(
            200,
            results({
              byCampaign: [
                {
                  key: CAMPAIGN_ID,
                  label: "Agency finance leads",
                  sent: 273,
                  contacted: 138,
                  replied: 22,
                  positive: 7,
                  unsubscribed: 2,
                  meetings: 0,
                },
              ],
            }),
          ),
      }),
    );
    renderAppAt("/campaigns");
    const cells = async (name: string) => {
      const row = (await screen.findByRole("link", { name })).closest("tr");
      return within(row as HTMLElement)
        .getAllByRole("cell")
        .map((cell) => cell.textContent);
    };
    await screen.findByText("273");
    expect((await cells("Agency finance leads")).slice(4, 6)).toEqual(["273", "22"]);
    expect((await cells("Studios")).slice(4, 6)).toEqual(["", ""]);
  });
});

describe("settings' side menu", () => {
  it("CR-150 marks only the open page as current, not Overview too", async () => {
    installNetwork(readyWorkspace());
    renderAppAt("/settings/attributes");
    const menu = await screen.findByRole("navigation", { name: "Settings sections" });
    const current = within(menu)
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page");
    expect(current.map((link) => link.textContent)).toEqual(["Attributes"]);
  });
});
