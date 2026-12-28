// CR-139: the workspace's sending rules on Settings: the daily cap per
// mailbox, the warm-up ramp, the gap between sends, the bounce rate that
// pauses a mailbox and the first email's length, saved as the `sending`
// settings section (the bounce rate shown as a percentage).
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API, apiError, installNetwork, json, readyRoutes, SESSION } from "./fixtures/fake-api.ts";
import { violations } from "./fixtures/home-page.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

const SENDING = `${API}/v1/settings/sending`;

const RULES = {
  dailyCap: 40,
  rampStartPerDay: 5,
  rampStepPerDay: 3,
  spacingMinSeconds: 120,
  spacingMaxSeconds: 480,
  bouncePauseRate: 0.05,
  bouncePauseMin: 3,
  firstEmailMaxWords: 120,
  firstEmailMaxLinks: 1,
};

const LIMITS = [
  { field: "dailyCap", direction: "atMost", bound: 40 },
  { field: "spacingMinSeconds", direction: "atLeast", bound: 120 },
  { field: "bouncePauseRate", direction: "atMost", bound: 0.05 },
];

function setting(value: Record<string, unknown>, version = 1) {
  return {
    setting: {
      section: "sending",
      value,
      version,
      updatedAt: null,
      updatedBy: null,
      limits: LIMITS,
    },
  };
}

describe("the sending rules setting", () => {
  it("CR-139 shows the rules and saves a changed cap and bounce rate", async () => {
    const network = installNetwork({
      ...readyRoutes(),
      [`GET ${SENDING}`]: () => json(200, setting(RULES)),
      [`PUT ${SENDING}`]: () => json(200, setting(RULES, 2)),
    });
    renderAppAt("/settings");
    const section = within(await screen.findByRole("region", { name: "Sending" }));
    expect(
      await section.findByText(
        "Up to 40 emails a day per mailbox, starting at 5 and adding 3 a day. 120 to 480 seconds between sends. A mailbox pauses above 5% bounces, from 3 bounces on.",
      ),
    ).toBeTruthy();
    await userEvent.click(section.getByRole("button", { name: "Edit" }));
    const sheet = within(await screen.findByRole("dialog", { name: "Sending rules" }));
    const cap = sheet.getByLabelText("Emails a day per mailbox");
    await userEvent.clear(cap);
    await userEvent.type(cap, "30");
    const rate = sheet.getByLabelText("Bounce rate that pauses a mailbox (%)");
    await userEvent.clear(rate);
    await userEvent.type(rate, "3");
    const least = sheet.getByLabelText("Fewest bounces before a mailbox pauses");
    await userEvent.clear(least);
    await userEvent.type(least, "4");
    await userEvent.click(sheet.getByRole("button", { name: "Save sending rules" }));
    await waitFor(() => {
      expect(network.sent(`PUT ${SENDING}`)[0]?.body).toEqual({
        value: { ...RULES, dailyCap: 30, bouncePauseRate: 0.03, bouncePauseMin: 4 },
        version: 1,
      });
    });
  });

  it("CR-139 says when a value goes past the instance's limit", async () => {
    installNetwork({
      ...readyRoutes(),
      [`GET ${SENDING}`]: () => json(200, setting(RULES)),
      [`PUT ${SENDING}`]: () => apiError(422, "setting.over_limit"),
    });
    renderAppAt("/settings");
    const section = within(await screen.findByRole("region", { name: "Sending" }));
    await userEvent.click(await section.findByRole("button", { name: "Edit" }));
    const sheet = within(await screen.findByRole("dialog", { name: "Sending rules" }));
    await userEvent.click(sheet.getByRole("button", { name: "Save sending rules" }));
    expect(
      await sheet.findByText(
        "A number goes past a limit set for this server. Choose one within the limit, or ask an instance admin to change the limit under Settings, Sending.",
      ),
    ).toBeTruthy();
  });

  it("CR-244 shows the server's limits, and what is wrong beside the field instead of sending it", async () => {
    const network = installNetwork({
      ...readyRoutes(),
      [`GET ${SENDING}`]: () => json(200, setting(RULES)),
      [`PUT ${SENDING}`]: () => json(200, setting(RULES, 2)),
    });
    renderAppAt("/settings");
    const section = within(await screen.findByRole("region", { name: "Sending" }));
    await userEvent.click(await section.findByRole("button", { name: "Edit" }));
    const sheet = within(await screen.findByRole("dialog", { name: "Sending rules" }));
    sheet.getByText("Once a mailbox has warmed up. At most 40 on this server.");
    sheet.getByText("At least 120 on this server.");
    sheet.getByText("At most 5 on this server.");
    const type = async (label: string, value: string) => {
      await userEvent.clear(sheet.getByLabelText(label));
      await userEvent.type(sheet.getByLabelText(label), value);
    };
    await type("Emails a day per mailbox", "50");
    await type("Shortest gap between sends (seconds)", "60");
    sheet.getByText("Too high: this server allows 40 at most.");
    sheet.getByText("Too low: this server needs 120 at least.");
    await userEvent.click(sheet.getByRole("button", { name: "Save sending rules" }));
    expect(document.activeElement).toBe(sheet.getByLabelText("Emails a day per mailbox"));
    await type("Emails a day per mailbox", "40");
    await type("Shortest gap between sends (seconds)", "600");
    sheet.getByText("The longest gap cannot be shorter than the shortest.");
    await userEvent.click(sheet.getByRole("button", { name: "Save sending rules" }));
    expect(network.sent(`PUT ${SENDING}`)).toEqual([]);
    expect(await violations()).toEqual([]);
    // Only instance admins see the limits as something to change.
    expect(section.queryByText("Limits for this server")).toBeNull();
  });

  it("CR-244 an instance admin changes the server's limits", async () => {
    const INSTANCE = `${SENDING}/instance`;
    const network = installNetwork({
      ...readyRoutes(),
      [`GET ${API}/v1/auth/session`]: () =>
        json(200, { session: { ...SESSION, instanceAdmin: true } }),
      [`GET ${SENDING}`]: () => json(200, setting(RULES)),
      [`GET ${INSTANCE}`]: () =>
        json(200, { setting: { ...setting(RULES, 0).setting, limits: [] } }),
      [`PUT ${INSTANCE}`]: () => json(200, setting(RULES, 1)),
    });
    renderAppAt("/settings");
    const section = within(await screen.findByRole("region", { name: "Sending" }));
    await userEvent.click(await section.findByRole("button", { name: "Edit limits" }));
    const sheet = within(await screen.findByRole("dialog", { name: "Limits for this server" }));
    const cap = sheet.getByLabelText("Emails a day per mailbox");
    await userEvent.clear(cap);
    await userEvent.type(cap, "50");
    await userEvent.click(sheet.getByRole("button", { name: "Save sending rules" }));
    await waitFor(() => {
      expect(network.sent(`PUT ${INSTANCE}`)[0]?.body).toEqual({
        value: { ...RULES, dailyCap: 50 },
        version: 0,
      });
    });
  });
});
