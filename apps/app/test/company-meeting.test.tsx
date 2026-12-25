// CR-158 in the app: a company someone booked a meeting at says so beside
// its name, and its timeline shows the booking, where it was made, and its
// cancellation.
import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ACCOUNT_COMPANY, accountRoutes, TIMELINE } from "./fixtures/account.ts";
import { company, companyRoutes, ONE } from "./fixtures/companies.ts";
import { installNetwork, json } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

const AT = Date.UTC(2026, 10, 20, 10);
const STARTS = Date.UTC(2026, 10, 24, 9, 30);

const entry = (type: string, seq: number, over: Record<string, unknown> = {}) => ({
  key: `mtg:${String(seq)}`,
  at: AT - seq * 1_000,
  threadId: null,
  by: null,
  type,
  person: "Priya Raman",
  startsAt: STARTS,
  provider: "calcom",
  ...over,
});

function open(meeting: Record<string, unknown> | null) {
  const items = [
    entry("meeting_cancelled", 1, { provider: "calendly" }),
    entry("meeting_booked", 2),
    entry("meeting_booked", 3, { person: "Lee Park", startsAt: null, provider: "calendly" }),
  ];
  installNetwork({
    ...companyRoutes(
      accountRoutes({ [TIMELINE]: () => json(200, { items, next: null, nextCursor: null }) }),
    ),
    [ONE]: () => json(200, { ...company(), people: [], siteSignals: [], ownSignals: [], meeting }),
  });
  renderAppAt(`/companies/${ACCOUNT_COMPANY}`);
}

describe("a meeting booked at a company", () => {
  it("CR-158 is said beside the company's name, and on the timeline with where it was booked", async () => {
    open({ startsAt: STARTS, bookedAt: AT, contactId: null, provider: "calcom" });
    expect(await screen.findByText(/^Meeting booked for 24 Nov/)).toBeTruthy();
    expect(await screen.findByText(/^Priya Raman booked a meeting for 24 Nov/)).toBeTruthy();
    expect(screen.getByText("Lee Park booked a meeting")).toBeTruthy();
    expect(screen.getByText("The meeting Priya Raman booked was cancelled")).toBeTruthy();
    expect(screen.getAllByText(/ · in Calendly$/)).toHaveLength(2);
    expect(screen.getByText(/ · in Cal\.com$/)).toBeTruthy();
  });

  it("CR-158 without one, or without its time, the company says no more than it knows", async () => {
    open({ startsAt: null, bookedAt: AT, contactId: null, provider: "calcom" });
    expect(await screen.findByText("Meeting booked")).toBeTruthy();
  });
});
