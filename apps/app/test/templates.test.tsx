// T-079: "Start from a template" on the new persona and new sequence screens
// (CR-070) in jsdom: the library's templates, filtered by industry, and
// starting one, which copies it into the workspace and opens the copy
// (AC-F035-2); an empty or unreachable library says so (CL-UI-04).
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { API, apiError, json, installNetwork } from "./fixtures/fake-api.ts";
import { persona, PERSONA_ID, personaRoutes } from "./fixtures/personas.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import { sequence, SEQUENCE_ID, sequenceRoutes } from "./fixtures/sequences.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeAll(() => {
  // jsdom has no pointer capture; Radix Select asks for it.
  Object.defineProperty(Element.prototype, "hasPointerCapture", { value: () => false });
  Object.defineProperty(Element.prototype, "releasePointerCapture", { value: () => undefined });
});

beforeEach(() => {
  resetSdk();
});

const PERSONAS = `GET ${API}/v1/template-library/personas`;
const AGENCY_PERSONAS = `GET ${API}/v1/template-library/personas?industry=Agencies`;
const START_PERSONA = `POST ${API}/v1/template-library/personas/rec_agency/start`;
const SEQUENCES = `GET ${API}/v1/template-library/sequences`;
const START_SEQUENCE = `POST ${API}/v1/template-library/sequences/rec_three_touches/start`;

const empty = { values: [], why: null };

function personaTemplate(id: string, name: string, industry: string, titles: string[]) {
  return {
    id,
    name,
    description: `${name}, ready to adjust.`,
    industry,
    goal: null as string | null,
    kind: "persona",
    persona: {
      titles: { values: titles, why: null },
      seniority: { values: ["head"], why: null },
      companies: {
        industries: [industry],
        employeesMin: 20,
        employeesMax: 200,
        locations: [],
        why: null,
      },
      signals: empty,
      keywords: empty,
      negatives: empty,
      pains: empty,
      disqualifiers: empty,
      research: { pages: [], maxPages: 8, fitThreshold: 60, why: null },
    },
  };
}

const AGENCY = personaTemplate("rec_agency", "Agency finance lead", "Agencies", [
  "Head of Finance",
  "Founder",
]);
const SAAS = personaTemplate("rec_saas", "SaaS revenue operations", "SaaS", ["RevOps Manager"]);

const THREE_TOUCHES = {
  id: "rec_three_touches",
  name: "Invoice reminders, three touches",
  description: "A first email and two short follow-ups a week apart.",
  industry: "Agencies",
  kind: "sequence",
  steps: [
    { delayDays: 0, subject: "Late invoices at {{company}}", body: "Hi {{first_name}}," },
    { delayDays: 3, subject: null, body: "A short nudge." },
    { delayDays: 7, subject: null, body: "Last one from me." },
  ],
};

async function violations(): Promise<string[]> {
  const result = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

describe("Start a persona from a template", () => {
  it("AC-F035-2 lists the library's personas, filters by industry and opens the copy it starts", async () => {
    const network = installNetwork(
      personaRoutes({
        [PERSONAS]: () =>
          json(200, { items: [AGENCY, SAAS], industries: ["Agencies", "SaaS"], skipped: 0 }),
        [AGENCY_PERSONAS]: () =>
          json(200, { items: [AGENCY], industries: ["Agencies", "SaaS"], skipped: 0 }),
        [START_PERSONA]: () =>
          json(201, persona({ version: 1, contentVersion: 1, scope: "personal" })),
      }),
    );
    renderAppAt("/personas/new");
    await userEvent.click(await screen.findByRole("button", { name: "Start from a template" }));
    const sheet = await screen.findByRole("dialog", { name: "Start a persona from a template" });
    const saas = await within(sheet).findByRole("listitem", { name: "SaaS revenue operations" });
    expect(within(saas).getByText("Writes to: RevOps Manager")).toBeTruthy();
    expect(await violations()).toEqual([]);

    within(sheet).getByRole("combobox", { name: "Industry" }).focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.click(await screen.findByRole("option", { name: "Agencies" }));
    await waitFor(() => {
      expect(within(sheet).queryByRole("listitem", { name: "SaaS revenue operations" })).toBeNull();
    });
    expect(network.sent(AGENCY_PERSONAS)).toHaveLength(1);

    await userEvent.click(
      within(sheet).getByRole("button", { name: "Start from Agency finance lead" }),
    );
    await waitFor(() => {
      expect(currentPath()).toBe(`/personas/${PERSONA_ID}`);
    });
    expect(network.sent(START_PERSONA)[0]?.body).toEqual({});
    await screen.findByText("Started Agency finance lead from a template.");
  });

  it("CL-UI-04 an empty library says so, and one BuildBase cannot serve says to try again", async () => {
    const network = installNetwork(
      personaRoutes({ [PERSONAS]: () => json(200, { items: [], industries: [], skipped: 0 }) }),
    );
    const view = renderAppAt("/personas/new");
    await userEvent.click(await screen.findByRole("button", { name: "Start from a template" }));
    expect(await screen.findByRole("heading", { name: "No persona templates yet" })).toBeTruthy();
    view.unmount();
    network.routes[PERSONAS] = () => apiError(503, "dependency.unavailable");
    renderAppAt("/personas/new");
    await userEvent.click(await screen.findByRole("button", { name: "Start from a template" }));
    expect(
      await screen.findByText(/The template library cannot be reached right now/),
    ).toBeTruthy();
  });
});

describe("Start a sequence from a template", () => {
  it("AC-F035-2 lists the library's sequences and opens the copy it starts", async () => {
    const network = installNetwork(
      sequenceRoutes({
        [SEQUENCES]: () =>
          json(200, { items: [THREE_TOUCHES], industries: ["Agencies"], skipped: 0 }),
        [START_SEQUENCE]: () =>
          json(201, sequence({ name: "Invoice reminders, three touches", version: 1 })),
      }),
    );
    renderAppAt("/sequences/new");
    await userEvent.click(await screen.findByRole("button", { name: "Start from a template" }));
    const sheet = await screen.findByRole("dialog", { name: "Start a sequence from a template" });
    const item = await within(sheet).findByRole("listitem", {
      name: "Invoice reminders, three touches",
    });
    expect(within(item).getByText("3 emails over 10 days")).toBeTruthy();
    await userEvent.click(
      within(item).getByRole("button", { name: "Start from Invoice reminders, three touches" }),
    );
    await waitFor(() => {
      expect(currentPath()).toBe(`/sequences/${SEQUENCE_ID}`);
    });
    expect(network.sent(START_SEQUENCE)[0]?.body).toEqual({});
  });

  it("CL-UI-03 a template that left the library says to pick another", async () => {
    installNetwork(
      sequenceRoutes({
        [SEQUENCES]: () =>
          json(200, { items: [THREE_TOUCHES], industries: ["Agencies"], skipped: 0 }),
        [START_SEQUENCE]: () => apiError(404, "template_library.not_found"),
      }),
    );
    renderAppAt("/sequences/new");
    await userEvent.click(await screen.findByRole("button", { name: "Start from a template" }));
    await userEvent.click(
      await screen.findByRole("button", { name: "Start from Invoice reminders, three touches" }),
    );
    expect(
      await screen.findByText("This template is no longer in the library. Pick another one."),
    ).toBeTruthy();
    expect(currentPath()).toBe("/sequences/new");
  });
});
