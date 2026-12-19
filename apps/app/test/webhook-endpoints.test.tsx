// CR-139: the Developers screen says when a webhook endpoint keeps failing
// and when it was turned off for failing. Fake values only.
import { cleanup, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { API, installNetwork, json, readyRoutes } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk, setSdk, WORKSPACES } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
  setSdk({ currentWorkspace: WORKSPACES[0] ?? null });
});
afterEach(cleanup);

const SINCE = Date.UTC(2026, 10, 5, 9, 42);

function endpoint(id: string, overrides: Record<string, unknown>) {
  return {
    id,
    url: `https://hooks.brightside.example/${id}`,
    description: "CRM",
    events: ["campaign.launched"],
    enabled: true,
    failingSince: null,
    disabledReason: null,
    secretLast4: "a1b2",
    createdAt: SINCE,
    createdBy: "usr_owner",
    ...overrides,
  };
}

describe("webhook endpoints", () => {
  it("CR-139 shows an endpoint that keeps failing, and one turned off for failing", async () => {
    installNetwork({
      ...readyRoutes(),
      [`GET ${API}/v1/webhook-endpoints`]: () =>
        json(200, {
          items: [
            endpoint("whk_failing", { failingSince: SINCE }),
            endpoint("whk_off", { enabled: false, failingSince: SINCE, disabledReason: "failing" }),
            endpoint("whk_fine", {}),
          ],
          max: 10,
          events: ["campaign.launched"],
        }),
      [`GET ${API}/v1/api-keys`]: () => json(200, { items: [], roles: [] }),
    });
    renderAppAt("/settings/developers");
    expect(await screen.findByText("Off: failed for a day")).toBeTruthy();
    expect(screen.getByText(/^Failing since/)).toBeTruthy();
    expect(screen.getByText(/new ones go out with the retries/)).toBeTruthy();
    expect(screen.getByText(/Fix the receiver, then turn it on\./)).toBeTruthy();
    expect(screen.getByText("On")).toBeTruthy();
  });
});
