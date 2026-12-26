// CR-226 in jsdom: campaigns, sequences, mailboxes and settings say what is
// going on, keep what was typed, offer only what the role may do, and ask
// before what cannot be taken back. Fake values only.
import { RESULTS_PERIOD_DAYS_MAX } from "@ce/core/constants";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { access } from "./fixtures/attributes.ts";
import {
  campaign,
  CAMPAIGN,
  CAMPAIGN_ENROLMENTS,
  CAMPAIGN_ID,
  campaignRoutes,
  PAUSE,
} from "./fixtures/campaigns.ts";
import { API, apiError, installNetwork, json, readyRoutes } from "./fixtures/fake-api.ts";
import { mailbox } from "./fixtures/mailbox-health.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { RESULTS, resultRoutes } from "./fixtures/results.ts";
import { resetSdk } from "./fixtures/sdk.ts";
import {
  enrolment,
  ENROLMENTS,
  LIST,
  MAILBOX_ID,
  SEQUENCE_ID,
  sequenceRoutes,
} from "./fixtures/sequences.ts";
import { openTab } from "./fixtures/tabs.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

const VIEWER = { [`GET ${API}/v1/auth/access`]: access([]) };
const HEALTH = `GET ${API}/v1/mailboxes/health`;
const HERE = `/campaigns/${CAMPAIGN_ID}`;

beforeEach(() => {
  resetSdk();
});

const fieldset = (inside: HTMLElement) => inside.closest("fieldset:disabled");

describe("campaigns", () => {
  it("CR-226 a role that may not launch reads a campaign without buttons to change it", async () => {
    installNetwork(campaignRoutes(VIEWER));
    renderAppAt(HERE);
    await screen.findByRole("heading", { level: 1, name: "Agency finance leads" });
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /^(Pause|Archive|Mark as)/ })).toBeNull();
    });
    expect(await screen.findByText("Someone who may launch campaigns can mark it.")).toBeTruthy();
    await openTab("Settings");
    const pool = await screen.findByRole("group", { name: "Send from" });
    expect(fieldset(pool)).toBeTruthy();
  });

  it("CR-226 a mailbox that is gone keeps a row, so it can be taken out of the pool", async () => {
    const GONE = "mbx_01JD0000000000000000000099";
    installNetwork(
      campaignRoutes({
        [CAMPAIGN]: () => json(200, campaign({ mailboxIds: [MAILBOX_ID, GONE] })),
      }),
    );
    renderAppAt(HERE);
    await openTab("Settings");
    const gone = await screen.findByRole("checkbox", {
      name: "A mailbox that was removed or is private to a teammate",
    });
    await userEvent.click(gone);
    expect(gone.getAttribute("aria-checked")).toBe("false");
  });

  it("CR-226 a pause that the server refuses says so", async () => {
    installNetwork(campaignRoutes({ [PAUSE]: () => apiError(500, "internal.error") }));
    renderAppAt(HERE);
    await userEvent.click(await screen.findByRole("button", { name: /^Pause/ }));
    const asked = screen.queryByRole("dialog");
    if (asked !== null)
      await userEvent.click(within(asked).getByRole("button", { name: /^Pause/ }));
    expect((await screen.findAllByRole("alert")).length).toBeGreaterThan(0);
  });

  it("CR-226 a contact held by its paused campaign says so, not that an email is due", async () => {
    installNetwork(
      campaignRoutes({
        [CAMPAIGN]: () => json(200, campaign({ status: "paused" })),
        [CAMPAIGN_ENROLMENTS]: () =>
          json(200, {
            items: [enrolment({ heldBy: "paused", nextAt: null })],
            next: null,
            nextCursor: null,
          }),
      }),
    );
    renderAppAt(HERE);
    await openTab("Contacts");
    const table = await screen.findByRole("table", { name: "Enrolled contacts, newest first" });
    expect(within(table).getByText(/paused/i)).toBeTruthy();
  });
});

describe("sequences", () => {
  it("CR-226 without the permission, sequences offer no New and the send window cannot change", async () => {
    installNetwork(sequenceRoutes(VIEWER));
    const { unmount } = renderAppAt("/sequences");
    await screen.findByText("Agency finance leads");
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /^New sequence/ })).toBeNull();
    });
    unmount();
    renderAppAt(`/sequences/${SEQUENCE_ID}`);
    const rules = await screen.findByRole("region", { name: "Sending rules" });
    await within(rules).findAllByText("Only Owners and Admins can change this.");
    expect(within(rules).queryByRole("button", { name: "Change window" })).toBeNull();
  });

  it("CR-226 the send window does not save an end before its start", async () => {
    installNetwork(
      sequenceRoutes({
        [ENROLMENTS]: () => json(200, { items: [], next: null, nextCursor: null }),
      }),
    );
    renderAppAt(`/sequences/${SEQUENCE_ID}`);
    const rules = await screen.findByRole("region", { name: "Sending rules" });
    await userEvent.click(await within(rules).findByRole("button", { name: "Change window" }));
    const form = within(within(rules).getByRole("form", { name: "Send window" }));
    const end = form.getByLabelText(/^(End|To|Until)/);
    await userEvent.clear(end);
    await userEvent.type(end, "07:00");
    expect(form.getByText("Choose an end later than the start.")).toBeTruthy();
    expect(form.getByRole<HTMLButtonElement>("button", { name: "Save window" }).disabled).toBe(
      true,
    );
  });

  it("CR-226 a refused list says what to do, in words", async () => {
    installNetwork(sequenceRoutes({ [LIST]: () => apiError(429, "http.rate_limited") }));
    renderAppAt("/sequences");
    expect(
      await screen.findByText(
        "That was a lot of tries in a short time. Wait a minute, then try again.",
      ),
    ).toBeTruthy();
  });
});

describe("mailboxes", () => {
  it("CR-226 a mailbox without an owner, one in trouble and a teammate's each say what to do", async () => {
    const said = (id: string, change: Record<string, unknown>) =>
      mailbox({ id: `mbx_01JD00000000000000000000${id}`, ...change });
    installNetwork({
      ...readyRoutes(),
      [HEALTH]: () =>
        json(200, {
          items: [
            said("11", { address: "one@example.com", status: "degraded" }),
            said("12", { address: "two@example.com", status: "awaiting_transfer", mine: false }),
            said("13", { address: "three@example.com", status: "reconnect_needed", mine: false }),
          ],
        }),
      [`GET ${API}/v1/domains`]: () =>
        json(200, {
          items: [],
          suggestions: [],
          mainDomain: null,
          cloudflare: { connected: false, masked: null },
        }),
    });
    renderAppAt("/mailboxes");
    await screen.findByText("one@example.com is having trouble signing in.");
    expect(screen.getByText("two@example.com is waiting for a new owner.")).toBeTruthy();
    const theirs = screen.getByText("three@example.com was signed out.").closest("[role]");
    expect(theirs?.textContent).toContain("The person who connected it has to reconnect it.");
    expect(within(theirs as HTMLElement).queryByRole("link", { name: "Reconnect" })).toBeNull();
  });
});

describe("results", () => {
  it("CR-226 an empty period of a running campaign offers the longest one", async () => {
    const empty = {
      totals: { sent: 0, replied: 0, positive: 0, unsubscribed: 0, meetings: 0 },
      byModel: [],
    };
    const base = resultRoutes();
    const answer = base[RESULTS];
    const whole = (await (typeof answer === "function" ? answer() : answer)?.json()) as object;
    const network = installNetwork({ ...base, [RESULTS]: () => json(200, { ...whole, ...empty }) });
    renderAppAt("/results");
    await screen.findByText("Nothing was sent in this period or campaign");
    await userEvent.click(
      screen.getByRole("button", { name: "Show all campaigns, longest period" }),
    );
    await waitFor(() => {
      expect(network.sent(`${RESULTS}?days=${RESULTS_PERIOD_DAYS_MAX}`)).toHaveLength(1);
    });
  });
});
