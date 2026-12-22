// CR-145 (audit finding R1): a campaign's and a step's own open and click
// tracking, set in the app (they were reachable only over the API and MCP),
// from a scripted network.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CAMPAIGN_ID, campaignRoutes } from "./fixtures/campaigns.ts";
import { API, installNetwork, json } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import { SEQUENCE_ID, sequenceRoutes } from "./fixtures/sequences.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

const CONTROLS = `GET ${API}/v1/tracking/controls`;
const SET_CAMPAIGN = `PUT ${API}/v1/tracking/controls/campaigns/${CAMPAIGN_ID}`;
const SET_STEP_2 = `PUT ${API}/v1/tracking/controls/sequences/${SEQUENCE_ID}/steps/2`;
const ACCESS = `GET ${API}/v1/auth/access`;

function control(overrides: Record<string, unknown>) {
  return {
    target: "campaign",
    campaignId: CAMPAIGN_ID,
    sequenceId: null,
    position: null,
    version: null,
    opens: null,
    clicks: true,
    untrackedLinks: ["https://cal.example.com/"],
    updatedBy: "u1",
    updatedAt: 1,
    ...overrides,
  };
}

const access = (permissions: string[]) => () =>
  json(200, { access: { role: "member", isOwner: false, permissions } });

beforeEach(() => {
  resetSdk();
});

describe("a campaign's tracking", () => {
  it("CR-145 shows the campaign's own control and saves a change", async () => {
    const network = installNetwork(
      campaignRoutes({
        [CONTROLS]: () => json(200, { controls: [control({})] }),
        [SET_CAMPAIGN]: () => json(200, { control: control({ opens: false }) }),
        [ACCESS]: access(["campaigns.launch", "resources.read"]),
      }),
    );
    renderAppAt(`/campaigns/${CAMPAIGN_ID}?tab=settings`);
    const section = await screen.findByRole("region", { name: "Open and click tracking" });
    const links = await within(section).findByRole("textbox", { name: "Links never tracked" });
    expect((links as HTMLTextAreaElement).value).toBe("https://cal.example.com/");
    const opens = within(section).getByRole("radiogroup", { name: "Opens" });
    await userEvent.click(within(opens).getByRole("radio", { name: "Off" }));
    await userEvent.click(within(section).getByRole("button", { name: "Save tracking" }));
    await waitFor(() => {
      expect(network.sent(SET_CAMPAIGN)[0]?.body).toEqual({
        opens: false,
        clicks: true,
        untrackedLinks: ["https://cal.example.com/"],
      });
    });
  });

  it("CR-145 someone who may not launch campaigns sees it read only", async () => {
    installNetwork(
      campaignRoutes({
        [CONTROLS]: () => json(200, { controls: [] }),
        [ACCESS]: access(["resources.read"]),
      }),
    );
    renderAppAt(`/campaigns/${CAMPAIGN_ID}?tab=settings`);
    const section = await screen.findByRole("region", { name: "Open and click tracking" });
    expect(
      await within(section).findByText("Only someone who may launch campaigns changes tracking."),
    ).toBeTruthy();
    expect(within(section).queryByRole("button", { name: "Save tracking" })).toBeNull();
  });
});

describe("tracking per step", () => {
  it("CR-145 a step of the sequence's current version saves its own control", async () => {
    const network = installNetwork(
      sequenceRoutes({
        [CONTROLS]: () => json(200, { controls: [] }),
        [SET_STEP_2]: () =>
          json(200, {
            control: control({
              target: "step",
              campaignId: null,
              sequenceId: SEQUENCE_ID,
              position: 2,
              version: 2,
            }),
          }),
        [ACCESS]: access(["campaigns.launch"]),
      }),
    );
    renderAppAt(`/sequences/${SEQUENCE_ID}`);
    const rules = await screen.findByRole("region", { name: "Sending rules" });
    await userEvent.click(await within(rules).findByText("Step 2"));
    const forms = within(rules).getAllByRole("radiogroup", { name: "Clicks" });
    expect(forms).toHaveLength(3);
    const second = forms[1];
    if (second === undefined) throw new Error("no second step");
    await userEvent.click(within(second).getByRole("radio", { name: "Off" }));
    const saves = within(rules).getAllByRole("button", { name: "Save tracking" });
    const save = saves[1];
    if (save === undefined) throw new Error("no save button");
    await userEvent.click(save);
    await waitFor(() => {
      expect(network.sent(SET_STEP_2)[0]?.body).toEqual({
        opens: null,
        clicks: false,
        untrackedLinks: [],
      });
    });
  });
});
