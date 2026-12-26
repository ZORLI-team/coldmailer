// T-080: archiving a campaign and the cooldown after a sequence in jsdom
// (CR-078). "Archive campaign" asks first, then archives; an archived
// campaign says so, offers no action and keeps its rules read only; the
// review queue offers no archived campaign, and a contact still cooling
// down is refused with the day they may join, as the API says it.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ARCHIVE,
  CAMPAIGN,
  CAMPAIGN_ID,
  CAMPAIGNS,
  campaign,
  campaignRoutes,
  campaignSummary,
  NOW,
} from "./fixtures/campaigns.ts";
import { apiError, installNetwork, json } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { APPROVE, DANIEL, reviewRoutes, RUN } from "./fixtures/review.ts";
import { resetSdk } from "./fixtures/sdk.ts";
import { openTab } from "./fixtures/tabs.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });
if (!("scrollIntoView" in Element.prototype))
  Object.defineProperty(Element.prototype, "scrollIntoView", { value: () => undefined });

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

const archived = () => campaign({ status: "archived", archivedAt: NOW });

describe("archiving a campaign", () => {
  it("T-080 Archive campaign says what happens, asks first and archives", async () => {
    const network = installNetwork(campaignRoutes({ [ARCHIVE]: () => json(200, archived()) }));
    renderAppAt(`/campaigns/${CAMPAIGN_ID}`);
    await userEvent.click(await screen.findByRole("button", { name: "Archive campaign" }));
    const dialog = within(
      await screen.findByRole("dialog", { name: "Archive Agency finance leads?" }),
    );
    expect(dialog.getByText(/Everyone still enrolled stops/)).toBeTruthy();
    expect(dialog.getByText(/another campaign may enrol there/)).toBeTruthy();
    expect(await violations()).toEqual([]);
    await userEvent.click(dialog.getByRole("button", { name: "Keep campaign" }));
    expect(network.sent(ARCHIVE)).toHaveLength(0);

    await userEvent.click(screen.getByRole("button", { name: "Archive campaign" }));
    const again = within(await screen.findByRole("dialog"));
    await userEvent.click(again.getByRole("button", { name: "Archive campaign" }));
    await screen.findByText(
      "Agency finance leads archived. Everyone still enrolled stops; its results stay.",
    );
    expect(network.sent(ARCHIVE)).toHaveLength(1);
  });

  it("CL-UI-03 a refused archive says what happened inside the dialog", async () => {
    installNetwork(campaignRoutes({ [ARCHIVE]: () => apiError(403, "auth.forbidden") }));
    renderAppAt(`/campaigns/${CAMPAIGN_ID}`);
    await userEvent.click(await screen.findByRole("button", { name: "Archive campaign" }));
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Archive campaign" }));
    expect(await dialog.findByText("That did not work.")).toBeTruthy();
  });

  it("T-080 an archived campaign says so, offers no action and keeps its rules read only", async () => {
    installNetwork(
      campaignRoutes({
        [CAMPAIGN]: () => json(200, archived()),
        [CAMPAIGNS]: () =>
          json(200, {
            items: [campaignSummary({ status: "archived", archivedAt: NOW })],
            next: null,
            nextCursor: null,
          }),
      }),
    );
    renderAppAt(`/campaigns/${CAMPAIGN_ID}`);
    await screen.findByText("Archived on 17 Nov 2026.");
    expect(screen.getByText(/the companies it held are free for other campaigns/)).toBeTruthy();
    expect(screen.queryByText("Launch checks pass.")).toBeNull();
    for (const name of ["Launch campaign", "Pause campaign", "Resume campaign", "Archive campaign"])
      expect(screen.queryByRole("button", { name })).toBeNull();
    await openTab("Settings");
    const rules = within(screen.getByRole("form", { name: "Sending rules" }));
    expect(rules.queryByRole("button", { name: "Save sending rules" })).toBeNull();
    expect(rules.getByRole<HTMLInputElement>("textbox", { name: "Subject line B" }).disabled).toBe(
      true,
    );
    expect(
      rules.getByText("An archived campaign keeps its sending rules as they were."),
    ).toBeTruthy();
    expect(await violations()).toEqual([]);

    renderAppAt("/campaigns");
    await userEvent.click(await screen.findByRole("button", { name: "Show archived" }));
    const table = await screen.findByRole("table", { name: "Campaigns, newest first" });
    expect(within(table).getByText("Archived")).toBeTruthy();
  });
});

describe("enrolling after archive and cooldown", () => {
  it("T-080 approving offers no archived campaign", async () => {
    installNetwork(
      reviewRoutes({
        [CAMPAIGNS]: () =>
          json(200, {
            items: [
              campaignSummary(),
              campaignSummary({
                id: "cmp_01JD0000000000000000000009",
                name: "Spring agency push",
                status: "archived",
                archivedAt: NOW,
              }),
            ],
            next: null,
            nextCursor: null,
          }),
      }),
    );
    renderAppAt(`/review?contact=${DANIEL}&run=${RUN}`);
    const pane = within(await screen.findByRole("region", { name: "Prospect" }));
    await userEvent.click(await pane.findByRole("button", { name: "Approve and enrol" }));
    const dialog = within(await screen.findByRole("dialog"));
    await dialog.findByRole("radio", { name: "Agency finance leads" });
    expect(dialog.queryByRole("radio", { name: "Spring agency push" })).toBeNull();
  });

  it("T-080 a contact still cooling down is refused with the day they may join another campaign", async () => {
    const message =
      "This contact finished a sequence recently, so they may join a campaign from 15 Feb 2027.";
    installNetwork(
      reviewRoutes({
        [APPROVE]: () =>
          apiError(
            409,
            "campaign.contact_cooling_down",
            { mayJoinAt: Date.UTC(2027, 1, 15, 12) },
            "Server text the app does not show.",
          ),
      }),
    );
    renderAppAt(`/review?contact=${DANIEL}&run=${RUN}`);
    const pane = within(await screen.findByRole("region", { name: "Prospect" }));
    await userEvent.click(await pane.findByRole("button", { name: "Approve and enrol" }));
    const dialog = within(await screen.findByRole("dialog"));
    await dialog.findByRole("radio", { name: "Agency finance leads" });
    await userEvent.click(dialog.getByRole("button", { name: "Approve and open next" }));
    expect(await dialog.findByText(message)).toBeTruthy();
  });
});
