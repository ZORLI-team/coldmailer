// CR-255: what came of writing to a company, on its page: recording a win,
// leaving one to an agent to look for, and taking one back.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ACCESS, access } from "./fixtures/attributes.ts";
import { company, COMPANY_ID, ONE } from "./fixtures/companies.ts";
import { API, installNetwork, json, readyRoutes, type Routes } from "./fixtures/fake-api.ts";
import { goalRoutes } from "./fixtures/goals.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

// Radix's Select asks for pointer capture, which jsdom does not have.
for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  Object.defineProperty(Element.prototype, name, { value: () => false });

beforeEach(() => {
  resetSdk();
});

const PRIYA = "ct_01JD0000000000000000000001";
const WIN = "win_01JD0000000000000000000001";
const WINS = `GET ${API}/v1/wins?companyId=${COMPANY_ID}&status=waiting&status=won&status=lost`;
const RECORD = `POST ${API}/v1/wins`;
const UNDO = `POST ${API}/v1/wins/${WIN}/undo`;

const win = (overrides: Record<string, unknown> = {}) => ({
  id: WIN,
  companyId: COMPANY_ID,
  contactId: PRIYA,
  goal: "mention",
  goalName: "Mention or link",
  win: "live",
  winName: "The mention is live",
  status: "won",
  link: "https://copperleafdigital.example/blog/tools",
  note: "Second paragraph.",
  campaignId: null,
  personaId: null,
  wonAt: Date.UTC(2026, 10, 16),
  checkedAt: null,
  nextCheckAt: Date.UTC(2026, 11, 16),
  recordedBy: "u1",
  createdAt: 1,
  ...overrides,
});

const person = {
  id: PRIYA,
  name: "Priya Raman",
  title: null,
  email: "priya@copperleafdigital.example",
  timeZone: null,
  foundOn: null,
  sharedAddress: null,
};

const routes = (items: unknown[], extra: Routes = {}): Routes => ({
  ...readyRoutes(),
  ...goalRoutes(),
  [ACCESS]: access(["threads.label"]),
  [ONE]: () =>
    json(200, company({ people: [person], siteSignals: [], meeting: null, archivedAt: null })),
  [WINS]: () => json(200, { items, next: null, nextCursor: null }),
  ...extra,
});

const pick = async (dialog: HTMLElement, label: string, option: string) => {
  await userEvent.click(within(dialog).getByRole("combobox", { name: label }));
  await userEvent.click(await screen.findByRole("option", { name: option }));
};

describe("what came of it, on a company's page", () => {
  it("CR-255 a win is listed with its page, and undone", async () => {
    const network = installNetwork(
      routes([win()], { [UNDO]: () => json(200, win({ status: "undone" })) }),
    );
    renderAppAt(`/companies/${COMPANY_ID}`);
    const row = within(await screen.findByRole("listitem", { name: "The mention is live" }));
    expect(row.getByText("Done")).toBeTruthy();
    expect(row.getByText(/Mention or link · Priya Raman/)).toBeTruthy();
    expect(row.getByText(/An agent looks on/)).toBeTruthy();
    expect(row.getByRole("link").getAttribute("href")).toBe(
      "https://copperleafdigital.example/blog/tools",
    );
    await userEvent.click(row.getByRole("button", { name: "Undo The mention is live" }));
    await screen.findByText(/^Took back "The mention is live"/);
    expect(network.sent(UNDO)).toHaveLength(1);
  });

  it("CR-255 a win is recorded, or left to an agent when the goal says how to check it", async () => {
    const network = installNetwork(routes([], { [RECORD]: () => json(200, win()) }));
    renderAppAt(`/companies/${COMPANY_ID}`);
    await userEvent.click(await screen.findByRole("button", { name: "Record a win" }));
    const dialog = await screen.findByRole("dialog", { name: "Record a win" });
    await pick(dialog, "Goal", "Mention or link");
    await pick(dialog, "What happened", "Said yes to a mention");
    // Only a person can say this one, so there is nothing to look for.
    expect(within(dialog).queryByRole("checkbox")).toBeNull();
    await pick(dialog, "What happened", "The mention is live");
    await userEvent.click(within(dialog).getByRole("checkbox", { name: /Not true yet/ }));
    const audit = await axe.run(dialog, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
      rules: { "color-contrast": { enabled: false } },
    });
    expect(audit.violations.map((each) => each.id)).toEqual([]);
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(network.sent(RECORD)[0]?.body).toEqual({
        contactId: PRIYA,
        goal: "mention",
        win: "live",
        happened: false,
      });
    });
    await screen.findByText("Saved. An agent looks for it.");
  });

  it("CR-259 one they did before is recorded once more, beside it", async () => {
    const network = installNetwork(routes([win()], { [RECORD]: () => json(200, win()) }));
    renderAppAt(`/companies/${COMPANY_ID}`);
    await userEvent.click(await screen.findByRole("button", { name: "Record a win" }));
    const dialog = await screen.findByRole("dialog", { name: "Record a win" });
    await pick(dialog, "Goal", "Mention or link");
    await pick(dialog, "What happened", "Said yes to a mention");
    expect(within(dialog).queryByRole("checkbox")).toBeNull();
    await pick(dialog, "What happened", "The mention is live");
    await userEvent.click(within(dialog).getByRole("checkbox", { name: /They did it again/ }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(network.sent(RECORD)[0]?.body).toMatchObject({ happened: true, again: true });
    });
  });
});
