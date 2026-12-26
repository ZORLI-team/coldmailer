// CR-204: the People screen shows everyone, at which stage and why, with the
// counts of every stage; Home, Companies and a company's page say the same.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { company, companyRoutes, COMPANY_ID, LIST } from "./fixtures/companies.ts";
import { apiError, installNetwork, json } from "./fixtures/fake-api.ts";
import {
  contactId,
  PEOPLE,
  peopleRoutes,
  person,
  PLACE_COUNTS,
  placeCounts,
} from "./fixtures/people.ts";
import { emptyWorkspace } from "./fixtures/home.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";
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

const table = () => screen.findByRole("table", { name: /People in this workspace/ });
const row = async (name: RegExp) => within(within(await table()).getByRole("row", { name }));
const stages = () => screen.findByRole("group", { name: "Filter by where they are" });

const TASK = "tsk_01JD0000000000000000000001";
const CAMPAIGN = "cmp_01JD0000000000000000000001";

describe("the People screen (CR-204)", () => {
  it("CR-204 shows everyone with where they are, why, and the way to act on it", async () => {
    installNetwork(
      peopleRoutes(
        [
          person(),
          person({
            id: contactId(2),
            name: "Tom Becker",
            stage: "writing",
            reason: "needs_person",
            taskId: TASK,
          }),
          person({
            id: contactId(3),
            name: "Lena Fischer",
            stage: "paused",
            reason: "campaign_paused",
            campaignId: CAMPAIGN,
            campaignName: "Agency finance leads",
          }),
          person({
            id: contactId(4),
            name: null,
            email: null,
            stage: "left_out",
            reason: "not_a_fit",
            detail: "Only 3 people work there",
          }),
          person({
            id: "enr_01JD0000000000000000000001",
            contactId: null,
            name: null,
            email: "someone@elsewhere.example",
            companyId: null,
            companyName: null,
            stage: "replied",
            reason: "replied",
          }),
        ],
        placeCounts({ in_review: 1, writing: 1, paused: 1, left_out: 1, replied: 1 }),
      ),
    );
    renderAppAt("/people");
    const priya = await row(/Priya Raman/);
    expect(priya.getByText("In review")).toBeTruthy();
    expect(priya.getByText("The first email waits for your approval")).toBeTruthy();
    expect(
      priya.getByRole("link", { name: "Open in Review: Priya Raman" }).getAttribute("href"),
    ).toBe(`/review?contact=${contactId(1)}`);
    const tom = await row(/Tom Becker/);
    expect(tom.getByRole("link", { name: /Open the task/ }).getAttribute("href")).toBe(
      `/tasks?task=${TASK}`,
    );
    const lena = await row(/Lena Fischer/);
    expect(lena.getByText("The campaign is paused")).toBeTruthy();
    expect(lena.getByRole("link", { name: "Agency finance leads" })).toBeTruthy();
    const left = await row(/No address yet/);
    expect(left.getByText("Their company does not fit: Only 3 people work there")).toBeTruthy();
    const stranger = await row(/someone@elsewhere.example/);
    expect(stranger.getByText("Added by address")).toBeTruthy();
    expect(stranger.getByRole("link", { name: /Open the inbox/ })).toBeTruthy();

    const pills = within(await stages());
    expect(pills.getAllByRole("button")).toHaveLength(12);
    expect(pills.getByRole("button", { name: "Everyone 5" })).toBeTruthy();
    expect(pills.getByRole("button", { name: "In review 1" })).toBeTruthy();
    expect(await violations()).toEqual([]);
  });

  it("CR-204 a stage and a search narrow the list, in the address, and Show more reaches the rest", async () => {
    const next = contactId(2);
    installNetwork(
      peopleRoutes([person()], placeCounts({ in_review: 1, queued: 2 }), {
        [`${PEOPLE}?stage=queued`]: () =>
          json(200, {
            items: [person({ id: next, name: "Tom Becker", stage: "queued" })],
            next,
            nextCursor: next,
          }),
        [`${PEOPLE}?stage=queued&cursor=${next}`]: () =>
          json(200, {
            items: [person({ id: contactId(3), name: "Lena Fischer", stage: "queued" })],
            next: null,
            nextCursor: null,
          }),
        [`${PEOPLE}?stage=queued&q=nobody`]: () =>
          json(200, { items: [], next: null, nextCursor: null }),
      }),
    );
    renderAppAt("/people");
    await row(/Priya Raman/);
    await userEvent.click(within(await stages()).getByRole("button", { name: "In the queue 2" }));
    await row(/Tom Becker/);
    expect(currentPath()).toBe("/people?stage=queued");
    expect(screen.getByText("1 of 2 shown")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Show more people" }));
    await row(/Lena Fischer/);
    await row(/Tom Becker/);
    expect(screen.queryByRole("button", { name: "Show more people" })).toBeNull();

    await userEvent.type(screen.getByRole("searchbox", { name: "Find a person" }), "nobody{Enter}");
    await screen.findByRole("heading", { name: 'Nobody matches "nobody"' });
    expect(currentPath()).toBe("/people?stage=queued&q=nobody");
    await userEvent.click(screen.getByRole("link", { name: "Show everyone" }));
    await row(/Priya Raman/);
  });

  it("CR-204 says so when nobody is there, or the list does not come", async () => {
    installNetwork(
      peopleRoutes([], placeCounts(), {
        [`${PEOPLE}?stage=paused`]: () => json(200, { items: [], next: null, nextCursor: null }),
        [`${PEOPLE}?stage=stopped`]: () => apiError(403, "auth.forbidden"),
      }),
    );
    const none = renderAppAt("/people");
    await screen.findByRole("heading", { name: "No people yet" });
    none.unmount();
    const paused = renderAppAt("/people?stage=paused");
    await screen.findByRole("heading", { name: "Nobody is at this stage" });
    paused.unmount();
    renderAppAt("/people?stage=stopped");
    await screen.findByRole("alert");
  });
});

describe("where companies and their people stand (CR-204)", () => {
  it("CR-204 Companies says where each stands and why, and filters by it", async () => {
    installNetwork(
      companyRoutes({
        [PLACE_COUNTS]: () => json(200, placeCounts({}, { not_started: 1, failed: 1 })),
        [`${LIST}?stage=failed`]: () =>
          json(200, {
            items: [
              company({ name: "Lumen Works", place: { stage: "failed", reason: "no_credits" } }),
            ],
            next: null,
            nextCursor: null,
          }),
        [`${LIST}?stage=fits`]: () => json(200, { items: [], next: null, nextCursor: null }),
      }),
    );
    renderAppAt("/companies");
    const list = within(await screen.findByRole("table"));
    expect(list.getByText("Not researched")).toBeTruthy();
    const pills = within(await stages());
    await userEvent.click(await pills.findByRole("button", { name: "Research failed 1" }));
    await screen.findByText("No credits were left");
    expect(currentPath()).toBe("/companies?stage=failed");
    await userEvent.click(within(await stages()).getByRole("button", { name: "Fits" }));
    await screen.findByRole("heading", { name: 'No company matches "Fits" here' });
  });

  it("CR-204 a company's page says where each person there stands", async () => {
    installNetwork(
      companyRoutes({
        [`${PEOPLE}?companyId=${COMPANY_ID}`]: () =>
          json(200, {
            items: [person({ stage: "stopped", reason: "bounced" })],
            next: null,
            nextCursor: null,
          }),
      }),
    );
    renderAppAt(`/companies/${COMPANY_ID}`);
    const people = within(
      await screen.findByRole("table", { name: /People known at this company/ }),
    );
    await people.findByText("Their address bounced");
    expect(people.getByText("Stopped")).toBeTruthy();
  });
});

describe("Home (CR-204)", () => {
  it("CR-204 counts everyone where they are, each a link to who they are", async () => {
    installNetwork(
      emptyWorkspace({
        [PLACE_COUNTS]: () => json(200, placeCounts({ queued: 1200, in_review: 3 }, { fits: 4 })),
      }),
    );
    renderAppAt("/");
    const panel = within(await screen.findByRole("region", { name: "Where everyone is" }));
    expect(panel.getByRole("heading", { name: "People: 1,203" })).toBeTruthy();
    const links = panel.getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["In review 3", "/people?stage=in_review"],
      ["In the queue 1,200", "/people?stage=queued"],
      ["Fits 4", "/companies?stage=fits"],
    ]);
    await waitFor(async () => {
      expect(await violations()).toEqual([]);
    });
  });
});
