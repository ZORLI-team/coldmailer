// CR-203: before approving first emails, a person reads how long they take
// at the mailboxes' daily limits.
import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { formatMoment } from "../src/lib/format.ts";
import { ownTimeZone } from "../src/lib/time-zones.ts";
import { CAMPAIGN_ID } from "./fixtures/campaigns.ts";
import { allRead, GROUP_ID, groupRoutes } from "./fixtures/email-groups.ts";
import { API, apiError, installNetwork, json, type Routes } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

const LAST = Date.UTC(2026, 11, 1, 9, 20);
const estimatePath = (count: number) =>
  `GET ${API}/v1/send-queue/estimate?${new URLSearchParams({
    campaignId: CAMPAIGN_ID,
    count: String(count),
    timeZone: ownTimeZone(),
  }).toString()}`;

function openGroup(extra: Routes) {
  const network = installNetwork(groupRoutes(allRead, extra));
  renderAppAt(`/review?group=${GROUP_ID}`);
  return network;
}

describe("the estimate before approving (CR-203)", () => {
  it("CR-203 a group says how many sending days the rest takes and when the last should go", async () => {
    openGroup({
      [estimatePath(19)]: () =>
        json(200, { firstAt: LAST - 1, lastAt: LAST, sendingDays: 3, paused: false }),
    });
    expect(
      await screen.findByText(
        `At your mailboxes' daily limits, these 19 take about 3 sending days. The last should go about ${formatMoment(LAST)}.`,
      ),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Approve the other 19" })).toBeTruthy();
  });

  it("CR-203 says when no mailbox can send, and never stands in the way when it fails", async () => {
    openGroup({
      [estimatePath(19)]: () =>
        json(200, { firstAt: null, lastAt: null, sendingDays: 0, paused: false }),
    });
    expect(await screen.findByText(/No mailbox of this campaign can send/)).toBeTruthy();
  });

  it("CR-203 approving is possible without an estimate", async () => {
    const network = openGroup({ [estimatePath(19)]: () => apiError(503, "test.down") });
    const button = await screen.findByRole("button", { name: "Approve the other 19" });
    await waitFor(() => {
      expect(network.sent(estimatePath(19)).length).toBeGreaterThan(0);
    });
    expect(button.hasAttribute("disabled")).toBe(false);
    expect(within(document.body).queryByText(/sending days/)).toBeNull();
  });
});
