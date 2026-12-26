// CR-139 (AC-F038-3): the companies fit scoring rejected, listed with the
// persona, the score and the reason, and moved back for that persona.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API, installNetwork, json, readyRoutes } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

const COMPANY = "co_01JC0000000000000000000001";
const PERSONA = "prs_01JC0000000000000000000001";
const REJECTED = `${API}/v1/fit/rejected`;
// Moved back for the row's persona.
const MOVE_BACK = `${API}/v1/fit/${COMPANY}/move-back?personaId=${PERSONA}`;

const ROW = {
  companyId: COMPANY,
  personaId: PERSONA,
  personaVersion: 2,
  runId: "cor_01JC0000000000000000000001",
  status: "rejected",
  source: "model",
  score: 41,
  threshold: 60,
  rule: null,
  reason: "Mostly one-off projects.",
  scoredAt: 1_765_000_000_000,
  movedBackBy: null,
  movedBackAt: null,
  companyName: "Kiln and Co",
  companyDomain: "kilnandco.example",
  personaName: "Agency finance lead",
};

describe("the rejected companies screen", () => {
  it("CR-139 lists each rejection with its persona, score and reason, and moves one back", async () => {
    const network = installNetwork({
      ...readyRoutes(),
      [`GET ${REJECTED}`]: () => json(200, { items: [ROW], next: null, nextCursor: null }),
      [`POST ${MOVE_BACK}`]: () =>
        json(200, {
          ...ROW,
          status: "accepted",
          source: "person",
          movedBackBy: "u",
          movedBackAt: 1,
        }),
    });
    renderAppAt("/companies/rejected");
    const table = within(
      await screen.findByRole("table", {
        name: "Companies rejected by fit scoring, newest first, with the persona, the rule or score, and the reason",
      }),
    );
    const row = within(table.getByRole("row", { name: /Kiln and Co/ }));
    expect(row.getByText("Agency finance lead")).toBeTruthy();
    expect(row.getByText("41 of 60 needed")).toBeTruthy();
    expect(row.getByText("Mostly one-off projects.")).toBeTruthy();
    network.routes[`GET ${REJECTED}`] = () =>
      json(200, { items: [], next: null, nextCursor: null });
    await userEvent.click(row.getByRole("button", { name: "Move Kiln and Co back" }));
    await waitFor(() => {
      expect(network.sent(`POST ${MOVE_BACK}`)).toHaveLength(1);
    });
    expect(await screen.findByText("No rejected companies")).toBeTruthy();
  });

  it("CR-139 the Companies screen links to it", async () => {
    installNetwork({
      ...readyRoutes(),
      [`GET ${API}/v1/companies`]: () => json(200, { items: [], next: null, nextCursor: null }),
      [`GET ${REJECTED}`]: () => json(200, { items: [], next: null, nextCursor: null }),
    });
    renderAppAt("/companies");
    await userEvent.click(await screen.findByRole("link", { name: "Rejected by fit" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Rejected by fit" })).toBeTruthy();
  });
});
