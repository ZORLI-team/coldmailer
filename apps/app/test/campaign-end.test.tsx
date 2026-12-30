// CR-260: a campaign with a last day says when it has ended, and the day can
// be changed on its page.
import { fireEvent, screen } from "@testing-library/react";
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
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

describe("a campaign's last day", () => {
  it("CR-260 a campaign that has ended says so, and its last day can be changed", async () => {
    const past = {
      key: "end_date",
      mailboxId: null,
      ok: false,
      problem: "end_date_passed",
      slots: [],
    };
    const ended = campaign({ endsOn: "2026-11-01", ended: true, checks: [past], ready: false });
    const network = installNetwork(
      campaignRoutes({
        [CAMPAIGN]: () => json(200, ended),
        [UPDATE_CAMPAIGN]: () => json(200, ended),
      }),
    );
    renderAppAt(`/campaigns/${CAMPAIGN_ID}?tab=settings`);
    expect(await screen.findByText("Ended")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Change the last day" })).toBeTruthy();
    const last = screen.getByLabelText<HTMLInputElement>("Last day (optional)");
    expect(last.value).toBe("2026-11-01");
    fireEvent.change(last, { target: { value: "2027-01-15" } });
    await userEvent.click(screen.getByRole("button", { name: "Save sending rules" }));
    await screen.findByText("Sending rules saved");
    expect(network.sent(UPDATE_CAMPAIGN)[0]?.body).toMatchObject({ endsOn: "2027-01-15" });
  });
});
