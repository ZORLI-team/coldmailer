// CR-204: a campaign's Contacts tab reaches every contact, and says when each
// one's next email goes.
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { formatMoment } from "../src/lib/format.ts";
import { CAMPAIGN_ENROLMENTS, CAMPAIGN_ID, campaignRoutes } from "./fixtures/campaigns.ts";
import { installNetwork, json } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import { enrolment } from "./fixtures/sequences.ts";
import { openTab } from "./fixtures/tabs.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

describe("a campaign's contacts", () => {
  it("CR-204 a campaign's contacts say when the next email goes, and Show more reaches all of them", async () => {
    const next = "enr_01JD0000000000000000000001";
    const nextAt = Date.UTC(2056, 0, 3, 9);
    installNetwork(
      campaignRoutes({
        [CAMPAIGN_ENROLMENTS]: () =>
          json(200, { items: [enrolment({ needsALook: false, nextAt })], next, nextCursor: next }),
        [`${CAMPAIGN_ENROLMENTS}?cursor=${next}`]: () =>
          json(200, {
            items: [
              enrolment({
                id: "enr_01JD0000000000000000000003",
                name: "Rhea Kapoor",
                stepsSent: 0,
              }),
            ],
            next: null,
            nextCursor: null,
          }),
      }),
    );
    renderAppAt(`/campaigns/${CAMPAIGN_ID}`);
    await openTab("Contacts");
    await screen.findByText(`The next email goes from ${formatMoment(nextAt)} (3:00 for them)`);
    expect(await screen.findByText("1 of 2 shown")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Show more contacts" }));
    await screen.findByText("Rhea Kapoor");
    expect(screen.queryByRole("button", { name: "Show more contacts" })).toBeNull();
  });
});
