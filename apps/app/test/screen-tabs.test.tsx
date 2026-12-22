// CR-153: the campaign and persona pages in tabs: what to do now comes first,
// each tab has its own address, and where a campaign's contacts are.
import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { whereContactsAre } from "../src/routes/campaigns/components/campaign-where.tsx";
import { CAMPAIGN_ID, campaignRoutes } from "./fixtures/campaigns.ts";
import { installNetwork } from "./fixtures/fake-api.ts";
import { PERSONA_ID, personaRoutes } from "./fixtures/personas.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import { enrolment } from "./fixtures/sequences.ts";
import { openTab } from "./fixtures/tabs.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

async function tabs(name: string) {
  const nav = await screen.findByRole("navigation", { name });
  const links = within(nav).getAllByRole("link");
  return {
    names: links.map((link) => link.textContent),
    open: links.filter((link) => link.getAttribute("aria-current")).map((link) => link.textContent),
  };
}

describe("a screen's tabs", () => {
  it("CR-153 a campaign opens on its progress, and a tab changes the address", async () => {
    installNetwork(campaignRoutes());
    renderAppAt(`/campaigns/${CAMPAIGN_ID}`);
    expect(await tabs("Campaign")).toEqual({
      names: ["Progress", "Emails", "Contacts", "Settings"],
      open: ["Progress"],
    });
    expect(screen.queryByRole("form", { name: "Sending rules" })).toBeNull();
    await openTab("Settings");
    await screen.findByRole("form", { name: "Sending rules" });
    expect(currentPath()).toBe(`/campaigns/${CAMPAIGN_ID}?tab=settings`);
    expect((await tabs("Campaign")).open).toEqual(["Settings"]);
  });

  it("CR-153 a persona opens on calibration, also from a link to it and past an unknown tab", async () => {
    installNetwork(personaRoutes());
    for (const at of ["", "?tab=fits#calibration", "?tab=nothing"]) {
      const { unmount } = renderAppAt(`/personas/${PERSONA_ID}${at}`);
      expect(await tabs("Persona")).toEqual({
        names: ["Calibrate and research", "Who fits", "Signals", "Versions"],
        open: ["Calibrate and research"],
      });
      unmount();
    }
  });

  it("CR-153 counts contacts where they are, leaving out the empty places", () => {
    const contacts = [
      enrolment({ status: "active", stepsSent: 2 }),
      enrolment({ status: "active", stepsSent: 0 }),
      enrolment({ status: "active", stepsSent: 2 }),
      enrolment({ status: "completed", stepsSent: 3 }),
    ] as unknown as Parameters<typeof whereContactsAre>[0];
    expect(whereContactsAre(contacts)).toEqual([
      { label: "Waiting for the first email", count: 1 },
      { label: "Email 2 sent, waiting for the next", count: 2 },
      { label: "Finished without a reply", count: 1 },
    ]);
  });
});
