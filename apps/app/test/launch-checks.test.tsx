// CR-123 UI-19: a campaign's launch checks name a domain's problem once,
// with every mailbox it stops, from a scripted network.
import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CAMPAIGN, CAMPAIGN_ID, campaign, campaignRoutes } from "./fixtures/campaigns.ts";
import { installNetwork, json } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import { MAILBOX_ID, MAILBOXES } from "./fixtures/sequences.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

describe("launch checks", () => {
  it("CR-123 UI-19 a domain's problem shows once, naming every mailbox it stops", async () => {
    const second = "mbx_01JD0000000000000000000099";
    const failing = campaign({
      checks: [
        { key: "mailbox", mailboxId: MAILBOX_ID, ok: false, problem: "domain_failing", slots: [] },
        { key: "mailbox", mailboxId: second, ok: false, problem: "domain_failing", slots: [] },
      ],
    });
    const mailbox = (id: string, address: string) => ({
      id,
      address,
      displayName: null,
      provider: "smtp",
      providerAppId: null,
      visibility: "shared",
      mine: true,
      status: "connected",
      connectedAt: 1,
    });
    installNetwork(
      campaignRoutes({
        [CAMPAIGN]: () => json(200, failing),
        [MAILBOXES]: () =>
          json(200, {
            items: [
              mailbox(MAILBOX_ID, "founder@example.com"),
              mailbox(second, "hello@example.com"),
            ],
          }),
      }),
    );
    renderAppAt(`/campaigns/${CAMPAIGN_ID}`);
    await screen.findByText(
      "example.com, the domain founder@example.com and hello@example.com send from, fails a DNS check. Its sending domain page shows which record to set.",
    );
    expect(screen.getAllByRole("link", { name: "Fix example.com" })).toHaveLength(1);
  });

  it("CR-139 an unnamed main domain asks for it, linking to where it is named", async () => {
    const unnamed = campaign({
      checks: [
        { key: "main_domain", mailboxId: null, ok: false, problem: "main_domain_unset", slots: [] },
      ],
    });
    installNetwork(campaignRoutes({ [CAMPAIGN]: () => json(200, unnamed) }));
    renderAppAt(`/campaigns/${CAMPAIGN_ID}`);
    await screen.findByText(
      "Name your main domain first, so your everyday email is never used for cold campaigns.",
    );
    const link = screen.getByRole("link", { name: "Name your main domain" });
    expect(link.getAttribute("href")).toBe("/mailboxes/domains#main-domain");
  });
});
