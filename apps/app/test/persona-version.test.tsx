// CR-123 (FLOW-5) in jsdom: a persona edited after its campaign was made,
// or after its calibration sample was checked, is said so; the campaign
// offers to move to the persona's current version. Fake values only.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CAMPAIGN,
  CAMPAIGN_ID,
  campaign,
  campaignRoutes,
  UPDATE_CAMPAIGN,
} from "./fixtures/campaigns.ts";
import { installNetwork, json } from "./fixtures/fake-api.ts";
import { persona, PERSONA, PERSONA_ID } from "./fixtures/personas.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { calibration, CALIBRATION, reviewRoutes } from "./fixtures/review.ts";
import { resetSdk } from "./fixtures/sdk.ts";
import { openTab } from "./fixtures/tabs.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

const onVersion = (version: number) =>
  campaign({ persona: { id: PERSONA_ID, name: "Agency finance lead", version } });

describe("a persona edited after its campaign", () => {
  it("CR-123 FLOW-5 the campaign says it uses an older version, and updates to the current one", async () => {
    let current = onVersion(2);
    const network = installNetwork(
      campaignRoutes({
        [CAMPAIGN]: () => json(200, current),
        [PERSONA]: () => json(200, persona({ version: 3 })),
        [UPDATE_CAMPAIGN]: () => {
          current = onVersion(3);
          return json(200, current);
        },
      }),
    );
    renderAppAt(`/campaigns/${CAMPAIGN_ID}`);
    const notice = await screen.findByText(
      "Agency finance lead has changed since this campaign was made",
    );
    const box = within(notice.closest("[role]") ?? document.body);
    expect(
      box.getByText(/This campaign uses version 2 of Agency finance lead; version 3 exists\./),
    ).toBeTruthy();
    await userEvent.click(box.getByRole("button", { name: "Update the campaign to version 3" }));
    await screen.findByText("The campaign now uses version 3 of Agency finance lead");
    expect(network.sent(UPDATE_CAMPAIGN)[0]?.body).toEqual({ personaVersion: 3 });
    await waitFor(() => {
      expect(screen.queryByText(/has changed since this campaign was made/)).toBeNull();
    });
  });

  it("CR-123 FLOW-5 a campaign on the current version says nothing", async () => {
    installNetwork(
      campaignRoutes({
        [CAMPAIGN]: () => json(200, onVersion(3)),
        [PERSONA]: () => json(200, persona({ version: 3 })),
      }),
    );
    renderAppAt(`/campaigns/${CAMPAIGN_ID}`);
    await screen.findByRole("heading", { level: 1, name: "Agency finance leads" });
    await openTab("Settings");
    await screen.findByRole("form", { name: "Sending rules" });
    expect(screen.queryByText(/has changed since this campaign was made/)).toBeNull();
  });
});

describe("a persona edited after its calibration", () => {
  it("CR-123 FLOW-5 the sample says which version it was checked for", async () => {
    installNetwork(
      reviewRoutes({
        [CALIBRATION]: () =>
          json(200, {
            ...calibration(),
            personaVersion: 4,
          }),
      }),
    );
    renderAppAt(`/personas/${PERSONA_ID}`);
    await screen.findByText("This sample was checked for version 3");
    expect(screen.getByText(/it is at version 4\. Research a new sample/)).toBeTruthy();
  });
});
