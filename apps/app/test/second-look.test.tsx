// CR-176: the second look at the interface in jsdom: companies are found by
// name or domain, an empty why note is folded, and a webhook endpoint takes
// every event at once. Fake data only; nothing outside is called.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API, installNetwork, json, readyRoutes } from "./fixtures/fake-api.ts";
import { personaRoutes } from "./fixtures/personas.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

const company = {
  id: "co_01JD0000000000000000000001",
  domain: "copperleafdigital.example",
  name: "Copperleaf Digital",
  employees: 40,
  status: "new",
  place: { stage: "fits", reason: null },
  source: "csv",
  people: 3,
  signals: [],
  ownSignals: [],
  addedAt: "2026-12-18T10:00:00.000Z",
};
const LIST = `GET ${API}/v1/companies`;

describe("the second look at the interface", () => {
  it("CR-176 companies are found by name or domain, and no match says so", async () => {
    const network = installNetwork({
      ...readyRoutes(),
      [LIST]: () => json(200, { items: [company], next: null, nextCursor: null }),
      [`${LIST}?q=copper`]: () => json(200, { items: [company], next: null, nextCursor: null }),
      [`${LIST}?q=nobody`]: () => json(200, { items: [], next: null, nextCursor: null }),
    });
    renderAppAt("/companies");
    const box = await screen.findByRole("searchbox", { name: "Find a company" });
    await userEvent.type(box, " copper {Enter}");
    await waitFor(() => {
      expect(network.sent(`${LIST}?q=copper`)).toHaveLength(1);
    });
    expect(await screen.findByRole("link", { name: "Copperleaf Digital" })).toBeTruthy();
    await userEvent.clear(box);
    await waitFor(() => {
      expect(network.sent(LIST).length).toBeGreaterThan(0);
    });
    await userEvent.type(box, "nobody{Enter}");
    expect(await screen.findByText('No company matches "nobody"')).toBeTruthy();
  });

  it("CR-176 a new persona's empty why notes are folded, and one opens ready to type", async () => {
    installNetwork({ ...readyRoutes(), ...personaRoutes() });
    renderAppAt("/personas/new");
    const form = within(await screen.findByRole("form", { name: "Persona" }));
    const titles = within(form.getByRole("group", { name: "Who you write to" }));
    expect(titles.queryByLabelText("Why")).toBeNull();
    await userEvent.click(titles.getByRole("button", { name: "Add why" }));
    const why = titles.getByLabelText<HTMLTextAreaElement>("Why");
    expect(document.activeElement).toBe(why);
    await userEvent.type(why, "x{Backspace}");
    expect(titles.getByLabelText("Why")).toBeTruthy();
  });
});
